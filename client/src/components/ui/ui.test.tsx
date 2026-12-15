import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { StatusBadge } from './StatusBadge';
import { Pagination } from './Pagination';
import { EmptyState } from './States';
import { RequireAuth } from '@/components/layout/Guards';
import { useAuth } from '@/stores/auth';
import type { User } from '@/lib/types';

describe('UI components', () => {
  it('shows human status labels', () => {
    render(<StatusBadge status="PENDING_REVIEW" />);
    expect(screen.getByText('In review')).toBeInTheDocument();
  });

  it('paginates and disables the ends', async () => {
    const onPage = vi.fn();
    render(<Pagination meta={{ page: 1, totalPages: 3, total: 30, limit: 10 }} onPage={onPage} />);
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(onPage).toHaveBeenCalledWith(2);
  });

  it('renders nothing for a single page', () => {
    const { container } = render(<Pagination meta={{ page: 1, totalPages: 1, total: 3, limit: 10 }} onPage={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders empty states with an action', () => {
    render(<EmptyState title="Nothing here" action={<button>Write</button>}>Start now</EmptyState>);
    expect(screen.getByRole('heading', { name: 'Nothing here' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Write' })).toBeInTheDocument();
  });
});

describe('RequireAuth', () => {
  const tree = (
    <MemoryRouter initialEntries={['/admin']}>
      <Routes>
        <Route path="/admin" element={<RequireAuth role="EDITOR"><p>Admin area</p></RequireAuth>} />
        <Route path="/login" element={<p>Login page</p>} />
        <Route path="/dashboard" element={<p>Dashboard</p>} />
      </Routes>
    </MemoryRouter>
  );
  const user = (role: User['role']) => ({ id: '1', email: 'a@b.c', username: 'a', name: 'A', role, emailVerified: true, hasPassword: true, createdAt: '', profile: null }) as User;

  it('sends signed-out visitors to sign in', () => {
    useAuth.setState({ user: null, ready: true });
    render(tree);
    expect(screen.getByText('Login page')).toBeInTheDocument();
  });
  it('sends users without the role to their dashboard', () => {
    useAuth.setState({ user: user('AUTHOR'), ready: true });
    render(tree);
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
  });
  it('lets the right role in', () => {
    useAuth.setState({ user: user('ADMIN'), ready: true });
    render(tree);
    expect(screen.getByText('Admin area')).toBeInTheDocument();
  });
});
