import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../utils/constants';
import { truncateText, shortIdentity } from '../utils/format';
import styles from './CardPreview.module.css';

interface CardPreviewProps {
  card: {
    publicKey: string;
    title: string;
    content: string;
    byline?: string;
    isPublic: boolean;
    uploaderIdentity?: string;
  };
  index?: number;
}

export function CardPreview({ card, index = 0 }: CardPreviewProps) {
  const navigate = useNavigate();

  const handleClick = () => {
    navigate(ROUTES.CARD_VIEW.replace(':publicKey', card.publicKey));
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleClick();
    }
  };

  return (
    <article
      className={styles.card}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      role="button"
      aria-label={`查看卡片: ${card.title}`}
      style={{ animationDelay: `${index * 0.05}s` }}
    >
      {/* Glow overlay */}
      <div className={styles.glow} aria-hidden="true" />

      {/* Badge */}
      <span
        className={`${styles.badge} ${card.isPublic ? styles.badgePublic : styles.badgePrivate}`}
      >
        {card.isPublic ? '公开' : '私密'}
      </span>

      {/* Content */}
      <div className={styles.body}>
        <h3 className={styles.title}>{card.title}</h3>
        <p className={styles.excerpt}>
          {truncateText(card.content, 100)}
        </p>
      </div>

      {/* Footer */}
      <div className={styles.footer}>
        {card.byline && (
          <span className={styles.author}>{card.byline}</span>
        )}
        {card.uploaderIdentity && (
          <span className={styles.identity}>
            {shortIdentity(card.uploaderIdentity, 8)}
          </span>
        )}
      </div>
    </article>
  );
}
