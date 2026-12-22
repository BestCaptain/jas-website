import { useState } from 'react'
import { ArrowLeft, Check, Copy, Mail } from 'lucide-react'
import { t } from '../shared/copy'
import { Modal } from './ui'

/** Windows drops longer addresses without a word. */
const LONGEST = 1900
export function mailLink(to: string, subject: string, body: string) {
  const link = (text: string) =>
    `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replaceAll('\n', '\r\n'))}`
  const full = link(body)
  // The dialog then offers the whole text to copy.
  return full.length > LONGEST ? link('') : full
}

/** Until the site can take payments, the customer sends the order from their own email app. */
export function MailOrder({
  to,
  subject,
  body,
  close,
  home,
}: {
  to: string
  subject: string
  body: string
  close: () => void
  home: () => void
}) {
  const w = t.mail
  const [sent, send] = useState(false)
  const [copied, mark] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(body)
      mark(true)
    } catch {
      // Without access to the clipboard, the text on screen can be selected.
    }
  }
  const back = (
    <a className="plain" href="/" onClick={home}>
      <ArrowLeft />
      {w.home}
    </a>
  )
  return (
    <Modal title={sent ? w.sent : w.title} close={close}>
      <div className="mail" aria-live="polite">
        {sent ? (
          <>
            <p>{w.check}</p>
            <p>
              {w.fallback}{' '}
              <a className="under" dir="ltr" href={'mailto:' + to}>
                {to}
              </a>
            </p>
            <pre dir="auto" tabIndex={0}>
              {body}
            </pre>
            <button type="button" className="primary" onClick={() => void copy()}>
              {copied ? w.copied : w.copy}
              {copied ? <Check /> : <Copy />}
            </button>
          </>
        ) : (
          <>
            <p>{w.text}</p>
            <p>{w.next}</p>
            <p>
              <b>{w.safe}</b>
            </p>
            <a className="primary" href={mailLink(to, subject, body)} onClick={() => send(true)}>
              {w.send}
              <Mail />
            </a>
          </>
        )}
        {back}
      </div>
    </Modal>
  )
}
