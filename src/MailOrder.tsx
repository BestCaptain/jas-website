import { ArrowLeft, Mail } from 'lucide-react'
import { t } from '../shared/copy'
import { Modal } from './ui'

/** Until the site can take payments, the order goes to JAS by email. */
export function MailOrder({
  support,
  email,
  reference,
  problem,
  pending,
  send,
  close,
  home,
}: {
  support: string
  /** Where JAS answers. */
  email: string
  /** Set once the order was sent. */
  reference: string
  problem: string
  pending: boolean
  send: () => void
  close: () => void
  home: () => void
}) {
  const w = t.mail
  const address = (
    <a className="under" dir="ltr" href={'mailto:' + support}>
      {support}
    </a>
  )
  const reply = (
    <p>
      {w.replyTo} <b dir="ltr">{email}</b>
    </p>
  )
  return (
    <Modal title={reference ? w.sent : w.title} close={() => !pending && close()}>
      <div className="mail" aria-live="polite">
        {reference ? (
          <>
            <p>{w.thanks}</p>
            {reply}
            <p>
              {t.reference}: <b dir="ltr">{reference}</b>
            </p>
            <p>
              {w.spam} {address}
            </p>
          </>
        ) : (
          <>
            <p>{w.text}</p>
            <p>{w.next}</p>
            {reply}
            <p>
              <b>{w.safe}</b>
            </p>
            {problem && (
              <p role="alert" className="warning">
                {problem} {problem === w.failed && address}
              </p>
            )}
            <button type="button" className="primary" disabled={pending} onClick={send}>
              {pending ? t.sending : w.send}
              <Mail />
            </button>
          </>
        )}
        {!pending && (
          <a className="plain" href="/" onClick={home}>
            <ArrowLeft />
            {w.home}
          </a>
        )}
      </div>
    </Modal>
  )
}
