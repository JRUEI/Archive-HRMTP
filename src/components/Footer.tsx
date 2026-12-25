import { GithubIcon } from './BrandIcons';

export default function Footer() {
  return (
    <footer className="nb-footer nb-dark-surface">
      <div className="nb-wrap nb-footer-inner">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-[length:var(--fs-sub)] font-black tracking-tight text-[var(--nb-cover-band-fg)]">
                はるまとぺーじ
              </span>
              <span className="text-[length:var(--fs-meta)] font-bold text-[var(--nb-cover-band-sub)]">
                非官方紀錄站
              </span>
            </div>

            <a
              href="https://github.com/JRUEI/Archive-HRMTP"
              target="_blank"
              rel="noopener noreferrer"
              className="self-start sm:self-auto inline-flex min-h-11 items-center gap-2 px-4 py-2 text-[length:var(--fs-meta)] font-bold text-[var(--nb-cover-band-fg)] border-2 border-[var(--nb-cover-band-rule)]"
            >
              <GithubIcon size={16} />
              <span>原始碼 · GitHub</span>
            </a>
          </div>

          <ul className="flex flex-col gap-2 text-[length:var(--fs-meta)] leading-relaxed text-[var(--nb-cover-band-sub)]">
            <li>本專案為粉絲自製的非公式內容整理庫。</li>
            <li>
              若相關權利人對本站內容有任何疑慮，請透過{' '}
              <a
                href="https://github.com/JRUEI/Archive-HRMTP/issues"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block py-3 -my-3 text-[var(--nb-lime)] underline underline-offset-4 font-bold"
              >
                GitHub Issue
              </a>{' '}
              告知，將儘速配合處理。
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
