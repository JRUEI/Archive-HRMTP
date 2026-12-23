import { GithubIcon } from './BrandIcons';

export default function Footer() {
  return (
    <footer className="border-t border-zinc-200 dark:border-zinc-800">
      {/* 與頁首、首頁集數列表共用同一組左右緣 */}
      <div className="max-w-browse mx-auto px-sp-200 lg:px-sp-400 py-sp-500 sm:py-sp-600">
        <div className="flex flex-col gap-sp-300">

          {/* 站名與原始碼連結 */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="text-base font-black tracking-tight">
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand-purple to-brand-green">
                「はるまとぺーじ」
              </span>
              <span className="text-zinc-900 dark:text-white">アーカイブ</span>
            </div>

            <a
              href="https://github.com/JRUEI/Archive-HRMTP"
              target="_blank"
              rel="noopener noreferrer"
              className="self-start sm:self-auto inline-flex min-h-11 items-center gap-2 px-4 py-2 rounded-full text-sm font-medium border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-brand-purple dark:hover:text-brand-purple hover:border-brand-purple/40 dark:hover:border-brand-purple/40 transition-all shadow-sm hover:shadow-md hover:-translate-y-0.5"
            >
              <GithubIcon size={16} />
              原始碼 · GitHub
            </a>
          </div>

          {/* 聲明：不另立標題，直接接在站名下方 */}
          <div>
            <ul className="flex flex-col gap-2 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
              <li>
                本專案為粉絲自製的非公式內容整理庫。
              </li>
              <li>
                若相關權利人對本站內容有任何疑慮，請透過{' '}
                <a
                  href="https://github.com/JRUEI/Archive-HRMTP/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-purple hover:underline underline-offset-4 font-medium"
                >
                  GitHub Issue
                </a>{' '}
                告知，將儘速配合處理。
              </li>
            </ul>
          </div>

        </div>
      </div>
    </footer>
  );
}
