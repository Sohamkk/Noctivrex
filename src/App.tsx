import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth/AuthProvider';

const Home = lazy(() => import('./pages/public/Home'));
const SignIn = lazy(() => import('./pages/public/SignIn'));
const SignUp = lazy(() => import('./pages/public/SignUp'));
const NotFound = lazy(() => import('./pages/public/NotFound'));
const Onboarding = lazy(() => import('./pages/app/Onboarding'));
const Dashboard = lazy(() => import('./pages/app/Dashboard'));

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) return <div className="skeleton" />;
  if (!user) return <Navigate to="/signin" replace />;
  return children;
}

export default function App() {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/signin" element={<SignIn />} />
        <Route path="/signup" element={<SignUp />} />
        <Route path="/onboarding" element={<RequireAuth><Onboarding /></RequireAuth>} />
        <Route path="/app" element={<RequireAuth><Dashboard /></RequireAuth>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
