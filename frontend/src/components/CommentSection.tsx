import { useState, useEffect, useCallback } from 'react';
import { fetchComments, postComment, ApiError } from '../services/api';
import type { Comment, BackendComment, AuthHeaders } from '../types';
import { LIMITS, ERROR_MESSAGES, COMMENT_IDENTITY_LENGTH } from '../utils/constants';
import { formatDate } from '../utils/format';
import { LoadingSpinner } from './shared/LoadingSpinner';
import { ErrorMessage } from './shared/ErrorMessage';
import styles from './CommentSection.module.css';

function mapBackendComment(c: BackendComment): Comment {
  return {
    commentId: c.commentId,
    identity: c.commentIdentity,
    nickname: c.nickname,
    content: c.content,
    replyTo: c.replyCommentId || undefined,
    createdAt: c.createdAt,
  };
}

interface CommentSectionProps {
  cardPublicKey: string;
  isAuthenticated: boolean;
  identity: string;
  authHeaders?: AuthHeaders;
}

export function CommentSection({
  cardPublicKey,
  isAuthenticated,
  authHeaders,
}: CommentSectionProps) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [nickname, setNickname] = useState('');
  const [content, setContent] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);

  const loadComments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchComments(cardPublicKey);
      setComments(res.comments.map(mapBackendComment));
    } catch (err) {
      if (err instanceof ApiError) {
        setError(ERROR_MESSAGES[err.code] || err.message);
      } else {
        setError(ERROR_MESSAGES.NETWORK_ERROR);
      }
    } finally {
      setLoading(false);
    }
  }, [cardPublicKey]);

  useEffect(() => {
    loadComments();
  }, [loadComments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedNickname = nickname.trim();
    const trimmedContent = content.trim();

    if (!trimmedContent) return;
    if (trimmedNickname.length > LIMITS.NICKNAME_MAX_LENGTH) return;
    if (trimmedContent.length > LIMITS.COMMENT_MAX_LENGTH) return;

    setPosting(true);
    setPostError(null);

    try {
      const res = await postComment(
        cardPublicKey,
        {
          nickname: trimmedNickname,
          content: trimmedContent,
          ...(replyTo ? { replyCommentId: replyTo } : {}),
        },
        authHeaders!
      );
      setComments((prev) => [...prev, mapBackendComment(res)]);
      setNickname('');
      setContent('');
      setReplyTo(null);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'BLACKLISTED') {
          setPostError(ERROR_MESSAGES.BLACKLISTED);
        } else {
          setPostError(ERROR_MESSAGES[err.code] || err.message);
        }
      } else {
        setPostError(ERROR_MESSAGES.NETWORK_ERROR);
      }
    } finally {
      setPosting(false);
    }
  };

  const handleReply = (commentId: string) => {
    setReplyTo(commentId);
    setContent('');
    setPostError(null);
  };

  const cancelReply = () => {
    setReplyTo(null);
    setPostError(null);
  };

  const replyingToComment = replyTo
    ? comments.find((c) => c.commentId === replyTo)
    : null;

  // ─── Loading State ───
  if (loading) {
    return <LoadingSpinner text="加载评论中..." size="sm" />;
  }

  // ─── Error State ───
  if (error) {
    return <ErrorMessage message={error} onRetry={loadComments} />;
  }

  return (
    <section className={styles.section}>
      <h3 className={styles.heading}>
        评论
        {comments.length > 0 && (
          <span className={styles.count}>({comments.length})</span>
        )}
      </h3>

      {/* ─── Post Form ─── */}
      {isAuthenticated ? (
        <form className={styles.form} onSubmit={handleSubmit}>
          <input
            className={styles.nicknameInput}
            type="text"
            placeholder="昵称 (选填)"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={LIMITS.NICKNAME_MAX_LENGTH}
            disabled={posting}
          />
          <div className={styles.textareaWrapper}>
            <textarea
              className={styles.textarea}
              placeholder="写下你的评论..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={LIMITS.COMMENT_MAX_LENGTH}
              rows={3}
              disabled={posting}
            />
            <span className={styles.charCount}>
              {content.length}/{LIMITS.COMMENT_MAX_LENGTH}
            </span>
          </div>

          {replyingToComment && (
            <div className={styles.replyIndicator}>
              <span>
                回复 @{replyingToComment.nickname || replyingToComment.identity}
              </span>
              <button
                type="button"
                className={styles.cancelReplyBtn}
                onClick={cancelReply}
              >
                取消回复
              </button>
            </div>
          )}

          {postError && <p className={styles.postError}>{postError}</p>}

          <button
            className={styles.submitBtn}
            type="submit"
            disabled={
              posting ||
              !content.trim() ||
              content.trim().length > LIMITS.COMMENT_MAX_LENGTH ||
              nickname.trim().length > LIMITS.NICKNAME_MAX_LENGTH
            }
          >
            {posting ? '发表中...' : '发表评论'}
          </button>
        </form>
      ) : (
        <div className={styles.authPrompt}>
          <p>请先认证后再评论</p>
        </div>
      )}

      {/* ─── Comment List ─── */}
      {comments.length === 0 ? (
        <p className={styles.empty}>暂无评论</p>
      ) : (
        <ul className={styles.commentList}>
          {comments.map((comment) => (
            <li key={comment.commentId} className={styles.commentItem}>
              <div className={styles.commentHeader}>
                <span className={styles.commentIdentity}>
                  {comment.identity.slice(0, COMMENT_IDENTITY_LENGTH)}
                </span>
                {comment.nickname && (
                  <span className={styles.commentNickname}>
                    {comment.nickname}
                  </span>
                )}
                {comment.replyTo && (
                  <span className={styles.replyBadge}>回复</span>
                )}
              </div>
              <p className={styles.commentContent}>{comment.content}</p>
              <div className={styles.commentFooter}>
                <span className={styles.commentTime}>
                  {formatDate(new Date())}
                </span>
                {isAuthenticated && !comment.replyTo && (
                  <button
                    className={styles.replyBtn}
                    onClick={() => handleReply(comment.commentId)}
                  >
                    回复
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
