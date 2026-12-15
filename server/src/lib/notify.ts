import { prisma, type NotificationType } from './prisma.ts';
import { emitToUser } from './socket.ts';
import { emails, sendMail } from './mailer.ts';
import { env } from '../config/env.ts';

interface NotifyInput {
  userId: string;
  type: NotificationType;
  message: string;
  actorId?: string | null;
  articleId?: string | null;
  commentId?: string | null;
  /** Path on the client the notification links to, used for the optional email. */
  link?: string;
}

/** Stores an in-app notification, pushes it over Socket.IO and, if the user opted in, emails it. */
export async function notify(input: NotifyInput) {
  if (input.actorId && input.actorId === input.userId) return null; // never notify yourself

  const notification = await prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      message: input.message,
      actorId: input.actorId ?? null,
      articleId: input.articleId ?? null,
      commentId: input.commentId ?? null,
    },
    include: {
      actor: { select: { id: true, name: true, username: true, profile: { select: { avatarUrl: true } } } },
      article: { select: { id: true, slug: true, title: true } },
    },
  });

  emitToUser(input.userId, 'notification', notification);

  const recipient = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { email: true, emailVerified: true, profile: { select: { emailNotifications: true } } },
  });
  if (recipient?.emailVerified && recipient.profile?.emailNotifications) {
    const mail = emails.notification(input.message, `${env.CLIENT_URL}${input.link ?? '/dashboard/notifications'}`);
    void sendMail({ to: recipient.email, ...mail });
  }
  return notification;
}
