export type Role = 'READER' | 'AUTHOR' | 'EDITOR' | 'ADMIN';
export type ArticleStatus = 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'SCHEDULED' | 'ARCHIVED' | 'REJECTED';

export interface Profile {
  bio: string | null;
  avatarUrl: string | null;
  website: string | null;
  location: string | null;
  twitter: string | null;
  github: string | null;
  emailNotifications?: boolean;
}

export interface User {
  id: string;
  email: string;
  username: string;
  name: string;
  role: Role;
  emailVerified: boolean;
  hasPassword: boolean;
  createdAt: string;
  profile: Profile | null;
}

export interface AuthorLite {
  id: string;
  name: string;
  username: string;
  profile: { avatarUrl: string | null; bio?: string | null } | null;
}

export interface CategoryLite { id: string; name: string; slug: string; color: string }
export interface Category extends CategoryLite { description: string | null; articleCount: number }
export interface TagLite { id: string; name: string; slug: string }

export interface ArticleCard {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  status: ArticleStatus;
  featured: boolean;
  readingTime: number;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  bookmarkCount: number;
  publishedAt: string | null;
  scheduledAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: AuthorLite;
  category: CategoryLite | null;
  tags: TagLite[];
  wordCount?: number;
  rejectionReason?: string | null;
  submittedAt?: string | null;
}

export interface ArticleFull extends ArticleCard {
  contentHtml: string;
  content?: unknown;
  metaTitle: string | null;
  metaDescription: string | null;
  canonicalUrl: string | null;
  categoryId: string | null;
  wordCount: number;
  author: AuthorLite & { followers?: number };
  isLiked?: boolean;
  isBookmarked?: boolean;
  isFollowingAuthor?: boolean;
  isPreview?: boolean;
}

export interface PageMeta { total: number; page: number; limit: number; totalPages: number }
export interface Paged<T> { items: T[]; meta: PageMeta }

export interface CommentNode {
  id: string;
  articleId: string;
  parentId: string | null;
  content: string;
  status: 'VISIBLE' | 'HIDDEN' | 'DELETED';
  likeCount: number;
  editedAt: string | null;
  createdAt: string;
  author: AuthorLite | null;
  isLiked: boolean;
  replies: CommentNode[];
}

export type NotificationType = 'NEW_FOLLOWER' | 'ARTICLE_LIKE' | 'NEW_COMMENT' | 'COMMENT_REPLY' | 'ARTICLE_APPROVED' | 'ARTICLE_REJECTED' | 'ARTICLE_PUBLISHED';
export interface Notification {
  id: string;
  type: NotificationType;
  message: string;
  readAt: string | null;
  createdAt: string;
  actor: AuthorLite | null;
  article: { id: string; slug: string; title: string } | null;
  commentId: string | null;
}

export interface Analytics {
  range: { start: string; end: string };
  totals: { views: number; uniqueReaders: number; likes: number; comments: number; bookmarks: number; engagementRate: number };
  series: { date: string; views: number; readers: number; likes: number; comments: number }[];
  topArticles: { id: string; title: string; slug: string; views: number; likes: number; comments: number }[];
  referrers: { source: string; views: number }[];
  devices: { device: string; views: number }[];
  signups?: { date: string; count: number }[];
}
