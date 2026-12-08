import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from './supabase';

/** Sends signed-out people to /login and non-admins to /dashboard; returns true once the member is an admin. */
export function useAdminGate(): boolean {
  const navigate = useNavigate();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!user) {
        navigate('/login');
        return;
      }
      const { data: member } = await supabase.from('members').select('role').eq('id', user.id).maybeSingle();
      if (cancelled) return;
      if (member?.role !== 'admin') {
        navigate('/dashboard');
        return;
      }
      setAuthorized(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return authorized;
}
