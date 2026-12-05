import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouter } from './routes/AppRouter.jsx';
import { AuthProvider } from './auth/AuthProvider.jsx';

const queryClient = new QueryClient();

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider><AppRouter /></AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
