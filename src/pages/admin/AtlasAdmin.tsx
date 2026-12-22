import { useEffect, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { useAdminGate } from '../../lib/useAdminGate';

/**
 * Network Atlas: ranks the team's contacts for a fund.
 *
 * The Atlas page itself is a static file (public/atlas/index.html) so the same page also runs as a
 * Claude artifact. Here it runs in "platform" mode: it holds no contact data, and reads and writes
 * only through the admin-checked atlas_* functions in Supabase with the signed-in admin's token,
 * which this page passes to the frame (same origin only) and refreshes when Supabase rotates it.
 */
const ATLAS_SRC = '/atlas/index.html?src=platform';

export default function AtlasAdmin() {
  const authorized = useAdminGate();
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!authorized) return;
    const url = String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '');
    const anon = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '');

    const send = (token: string | undefined) => {
      const target = frame.current?.contentWindow;
      if (!target || !token) return;
      target.postMessage({ type: 'atlas-auth', url, anon, token }, window.location.origin);
    };
    const sendCurrent = async () => {
      const { data } = await supabase.auth.getSession();
      send(data.session?.access_token);
    };

    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === 'atlas-ready') void sendCurrent();
    };
    window.addEventListener('message', onMessage);
    // The frame may have loaded before this effect ran; it waits for the first token either way.
    void sendCurrent();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => send(session?.access_token));

    return () => {
      window.removeEventListener('message', onMessage);
      sub.subscription.unsubscribe();
    };
  }, [authorized]);

  if (!authorized) {
    return (
      <div className="flex min-h-[100svh] items-center justify-center bg-parchment">
        <p className="text-sm text-slate">Checking access</p>
      </div>
    );
  }

  return (
    <iframe
      ref={frame}
      src={ATLAS_SRC}
      title="Network Atlas"
      className="block h-[100dvh] w-full border-0 bg-parchment"
    />
  );
}
