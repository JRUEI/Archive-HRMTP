import type { ReactNode } from 'react';

const TOKEN_RE = /(書籤名「[^」]+」|\*\*[^*]+\*\*)/g;

/**
 * 將內文中的 `書籤名「X」` 轉成青蘋果綠書籤造型（.nb-siori），
 * 並支援 `**粗體**`，不依賴 dangerouslySetInnerHTML。
 */
export function renderNotebookText(text: string): ReactNode {
  if (!text) return null;
  const parts = text.split(TOKEN_RE);
  if (parts.length === 1) return text;

  return parts.map((part, i) => {
    const siori = part.match(/^書籤名「(.+)」$/);
    if (siori) {
      return (
        <span key={i}>
          書籤名
          <span className="nb-siori">{siori[1]}</span>
        </span>
      );
    }
    const bold = part.match(/^\*\*(.+)\*\*$/);
    if (bold) {
      return (
        <strong key={i} className="font-extrabold">
          {bold[1]}
        </strong>
      );
    }
    return part;
  });
}

/** 標題在頓號、逗號、冒號後插入可換行點，避免長詞整塊擠爆窄版 */
export function renderBalancedHeading(title: string): ReactNode {
  const parts = title.split(/([,、：，])/g);
  if (parts.length === 1) return title;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <span key={i}>
        {part}
        <wbr />
      </span>
    ) : (
      part
    ),
  );
}
