import { NavLink } from 'react-router-dom';
import { APP_NAME } from '../utils/constants';
import styles from './Header.module.css';

export function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <NavLink to="/" className={styles.brand}>
          <span className={styles.brandIcon}>🃏</span>
          <span className={styles.brandText}>{APP_NAME}</span>
        </NavLink>
        <nav className={styles.nav}>
          <NavLink
            to="/upload"
            className={({ isActive }) =>
              `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
            }
          >
            上传
          </NavLink>
          <NavLink
            to="/draw"
            className={({ isActive }) =>
              `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
            }
          >
            抽卡
          </NavLink>
          <NavLink
            to="/library"
            className={({ isActive }) =>
              `${styles.navLink} ${isActive ? styles.navLinkActive : ''}`
            }
          >
            库
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
