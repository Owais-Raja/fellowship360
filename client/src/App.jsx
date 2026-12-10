import { MotionConfig } from 'framer-motion';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouter } from './routes/AppRouter.jsx';
import { AuthProvider } from './auth/AuthProvider.jsx';

const queryClient = new QueryClient();

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <AuthProvider><AppRouter /></AuthProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
}

export default App;
