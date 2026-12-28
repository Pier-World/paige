import { Link } from 'react-router-dom';
import { buttonClass } from '../components/ui/buttonClass';

const NotFoundPage = () => {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-parchment px-6 py-16">
      <img src="/pier-wordmark.svg" alt="Pier" width={600} height={186} className="h-6 w-auto" />
      <h1 className="page-title mt-10">
        Page not found
      </h1>
      <p className="mt-3 max-w-md text-center text-[16px] text-body">
        This page does not exist or is no longer available.
      </p>
      <Link to="/dashboard" className={`${buttonClass()} mt-8`}>
        Return to dashboard
      </Link>
    </div>
  );
};

export default NotFoundPage;
