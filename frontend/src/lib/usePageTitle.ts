import { useEffect } from 'react'

const SITE_TITLE = 'Fishtank'

// The title of the browser tab while a page shows. The server fills in the same titles for chat apps and search
// engines (fishtank/pages.py). title is null while the page does not know it yet, the tab keeps what it has then
export function usePageTitle(title: string | null) {
  useEffect(() => {
    if (title !== null) document.title = `${title} · ${SITE_TITLE}`
  }, [title])
  // the next page may not have a title of its own
  useEffect(
    () => () => {
      document.title = SITE_TITLE
    },
    [],
  )
}
