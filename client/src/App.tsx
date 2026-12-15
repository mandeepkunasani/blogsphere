import { lazy, Suspense, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { refreshAccessToken } from '@/lib/api';
import { useAuth } from '@/stores/auth';
import { useRealtimeNotifications } from '@/hooks/useRealtime';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { GuestOnly, RequireAuth } from '@/components/layout/Guards';
import { PageLoader } from '@/components/ui/States';
import HomePage from '@/pages/public/HomePage';
import ArticlePage from '@/pages/public/ArticlePage';

const p = <T extends Record<string, unknown>>(f: () => Promise<T>, name: keyof T) =>
  lazy(() => f().then((m) => ({ default: m[name] as React.ComponentType })));

const CategoryPage = p(() => import('@/pages/public/ListingPages'), 'CategoryPage');
const TagPage = p(() => import('@/pages/public/ListingPages'), 'TagPage');
const AuthorPage = lazy(() => import('@/pages/public/AuthorPage'));
const SearchPage = lazy(() => import('@/pages/public/SearchPage'));
const NotFound = lazy(() => import('@/pages/public/NotFound'));
const NewsletterConfirm = p(() => import('@/pages/public/NewsletterPages'), 'NewsletterConfirm');
const NewsletterUnsubscribe = p(() => import('@/pages/public/NewsletterPages'), 'NewsletterUnsubscribe');

const Login = p(() => import('@/pages/auth/AuthPages'), 'LoginPage');
const Register = p(() => import('@/pages/auth/AuthPages'), 'RegisterPage');
const Forgot = p(() => import('@/pages/auth/AuthPages'), 'ForgotPasswordPage');
const Reset = p(() => import('@/pages/auth/AuthPages'), 'ResetPasswordPage');
const Verify = p(() => import('@/pages/auth/AuthPages'), 'VerifyEmailPage');

const Overview = lazy(() => import('@/pages/dashboard/OverviewPage'));
const MyArticles = lazy(() => import('@/pages/dashboard/ArticlesPage'));
const Editor = lazy(() => import('@/pages/dashboard/EditorPage'));
const AuthorAnalytics = lazy(() => import('@/pages/dashboard/AnalyticsPage'));
const MyComments = lazy(() => import('@/pages/dashboard/CommentsPage'));
const Followers = lazy(() => import('@/pages/dashboard/FollowersPage'));
const Bookmarks = lazy(() => import('@/pages/dashboard/BookmarksPage'));
const Notifications = lazy(() => import('@/pages/dashboard/NotificationsPage'));
const Settings = lazy(() => import('@/pages/dashboard/SettingsPage'));

const AdminOverview = lazy(() => import('@/pages/admin/AdminOverview'));
const Moderation = lazy(() => import('@/pages/admin/ModerationPage'));
const AdminComments = lazy(() => import('@/pages/admin/AdminCommentsPage'));
const Reports = lazy(() => import('@/pages/admin/ReportsPage'));
const Users = lazy(() => import('@/pages/admin/UsersPage'));
const Categories = p(() => import('@/pages/admin/TaxonomyPages'), 'CategoriesPage');
const Tags = p(() => import('@/pages/admin/TaxonomyPages'), 'TagsPage');
const Newsletter = lazy(() => import('@/pages/admin/NewsletterPage'));
const Audit = lazy(() => import('@/pages/admin/AuditPage'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function App() {
  // Restore the session from the httpOnly refresh cookie on load.
  useEffect(() => {
    refreshAccessToken().finally(() => useAuth.getState().markReady());
  }, []);
  useRealtimeNotifications();

  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route index element={<HomePage />} />
            <Route path="article/:slug" element={<ArticlePage />} />
            <Route path="category/:slug" element={<CategoryPage />} />
            <Route path="tag/:slug" element={<TagPage />} />
            <Route path="u/:username" element={<AuthorPage />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="newsletter/confirm" element={<NewsletterConfirm />} />
            <Route path="newsletter/unsubscribe" element={<NewsletterUnsubscribe />} />
            <Route path="login" element={<GuestOnly><Login /></GuestOnly>} />
            <Route path="register" element={<GuestOnly><Register /></GuestOnly>} />
            <Route path="forgot-password" element={<Forgot />} />
            <Route path="reset-password" element={<Reset />} />
            <Route path="verify-email" element={<Verify />} />
            <Route path="*" element={<NotFound />} />
          </Route>

          <Route path="dashboard" element={<RequireAuth><DashboardLayout area="writer" /></RequireAuth>}>
            <Route index element={<Overview />} />
            <Route path="articles" element={<RequireAuth role="AUTHOR"><MyArticles /></RequireAuth>} />
            <Route path="editor" element={<RequireAuth role="AUTHOR"><Editor /></RequireAuth>} />
            <Route path="editor/:id" element={<RequireAuth role="AUTHOR"><Editor /></RequireAuth>} />
            <Route path="analytics" element={<RequireAuth role="AUTHOR"><AuthorAnalytics /></RequireAuth>} />
            <Route path="comments" element={<RequireAuth role="AUTHOR"><MyComments /></RequireAuth>} />
            <Route path="followers" element={<Followers />} />
            <Route path="bookmarks" element={<Bookmarks />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="settings" element={<Settings />} />
          </Route>

          <Route path="admin" element={<RequireAuth role="EDITOR"><DashboardLayout area="admin" /></RequireAuth>}>
            <Route index element={<AdminOverview />} />
            <Route path="moderation" element={<Moderation />} />
            <Route path="comments" element={<AdminComments />} />
            <Route path="reports" element={<Reports />} />
            <Route path="users" element={<RequireAuth role="ADMIN"><Users /></RequireAuth>} />
            <Route path="categories" element={<RequireAuth role="ADMIN"><Categories /></RequireAuth>} />
            <Route path="tags" element={<RequireAuth role="ADMIN"><Tags /></RequireAuth>} />
            <Route path="newsletter" element={<RequireAuth role="ADMIN"><Newsletter /></RequireAuth>} />
            <Route path="audit" element={<RequireAuth role="ADMIN"><Audit /></RequireAuth>} />
          </Route>
        </Routes>
      </Suspense>
    </>
  );
}
