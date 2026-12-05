import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthContext } from './AuthContext.js';
import { RequireAuth } from './RequireAuth.jsx';

afterEach(cleanup);
function renderGuard(user) {
  return render(<AuthContext.Provider value={{ user }}><MemoryRouter initialEntries={['/review']}><Routes>
    <Route path="/login" element={<h1>Sign in required</h1>} />
    <Route element={<RequireAuth roles={['OFFICER', 'ADMIN']} />}><Route path="/review" element={<h1>Review queue</h1>} /></Route>
  </Routes></MemoryRouter></AuthContext.Provider>);
}
it('redirects unauthenticated visitors', () => {
  renderGuard(null);
  expect(screen.getByRole('heading')).toHaveTextContent('Sign in required');
});
it('does not render officer content to applicants', () => {
  renderGuard({ role: 'APPLICANT' });
  expect(screen.getByRole('alert')).toHaveTextContent('You do not have access');
  expect(screen.queryByText('Review queue')).not.toBeInTheDocument();
});
it.each(['OFFICER', 'ADMIN'])('allows %s users', (role) => {
  renderGuard({ role });
  expect(screen.getByRole('heading')).toHaveTextContent('Review queue');
});
