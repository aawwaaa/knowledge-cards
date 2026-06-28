import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import styles from './MarkdownRenderer.module.css';

interface MarkdownRendererProps {
  content: string;
}

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  return (
    <div className={styles.wrapper}>
      <ReactMarkdown
        className="markdown-body"
        remarkPlugins={[remarkGfm]}
        allowedElements={[
          'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
          'p', 'br', 'hr',
          'ul', 'ol', 'li',
          'blockquote',
          'code', 'pre',
          'table', 'thead', 'tbody', 'tr', 'th', 'td',
          'a',
          'strong', 'em', 'del', 'ins',
          'img',
        ]}
        unwrapDisallowed
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
