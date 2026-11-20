import { alertText, dueText, formatAlertTime } from './alertCopy.js'

/**
 * Text message copy (it-13 D8): the due-dose prompt of FR-27, the companion alerts of FR-32 and
 * FR-33, the FR-30c follow-up and the FR-06 pairing notices.
 *
 * Built only from the facts the database hands out with the text (the notice payload, which is
 * the audited FR-34 set, or the same dose facts for the person's own phone). The wording is the
 * app's notice wording (src/domain/companion-copy.ts), so a text and the in-app card agree.
 * Anything missing throws: a text is never sent half-built.
 */

const PREFIX = 'Medify: '

const SUSPENDED = Object.freeze({
  deactivated: (p) =>
    `${p} has deactivated their account, so you won't get alerts for ${p}'s doses. If ${p} signs in again, alerts resume.`,
  deletion_requested: (p) => `${p} has asked to delete their account, so you won't get alerts for ${p}'s doses.`,
  admin_deactivated: (p) => `${p}'s account isn't active, so you won't get alerts for ${p}'s doses.`,
})

const PAIRING = Object.freeze({
  primary_suspended: (n) => {
    const say = SUSPENDED[n.reason]
    if (!say) throw new Error(`sms copy: unknown suspension reason "${n.reason}"`)
    return say(need(n, 'primary_name'))
  },
  primary_resumed: (n) => {
    const p = need(n, 'primary_name')
    return `${p}'s account is active again, so alerts for ${p}'s doses are back on.`
  },
  companion_suspended: (n) =>
    `${need(n, 'companion_name')}'s account isn't active, so no one is told when you don't confirm a dose.`,
  companion_resumed: (n) => {
    const c = need(n, 'companion_name')
    return `${c}'s account is active again, so ${c} is told when you don't confirm a dose.`
  },
  companion_left: (n) =>
    `${need(n, 'companion_name')} stopped being your companion, so no one is told when you don't confirm a dose. ` +
    'You can ask someone else on Companions.',
  primary_deleted: (n) =>
    `${need(n, 'primary_name')}'s account has been deleted, so you will no longer get alerts for their doses.`,
  companion_deleted: (n) =>
    `${need(n, 'companion_name')}'s account has been deleted, so they are no longer your companion. ` +
    'You can ask someone else on Companions.',
})

function need(payload, field) {
  const value = payload?.[field]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`sms copy: the payload has no ${field}`)
  }
  return value
}

function needDose(payload) {
  for (const field of ['medication_name', 'dosage', 'scheduled_for']) need(payload, field)
}

function promptText(payload, timeZone) {
  needDose(payload)
  const due = dueText(payload, timeZone)
  const when = payload.schedule_kind === 'window' && due.startsWith('this ') ? due : `at ${due}`
  return `${payload.medication_name} ${payload.dosage} is due ${when}. Open Medify to confirm when you have taken it.`
}

function companionAlertText(payload, timeZone) {
  needDose(payload)
  need(payload, 'primary_name')
  const { title, body } = alertText(payload, timeZone)
  return `${title}. ${body}`
}

function followupText(payload, timeZone) {
  needDose(payload)
  const p = need(payload, 'primary_name')
  const confirmedAt = formatAlertTime(need(payload, 'confirmed_at'), timeZone)
  const when =
    payload.schedule_kind === 'window' && payload.window_name
      ? payload.window_name
      : formatAlertTime(payload.scheduled_for, timeZone)
  const told = `The ${when} ${payload.medication_name} dose you were told about was confirmed at ${confirmedAt}`
  const body =
    payload.recorded_offline === true
      ? `${told} on ${p}'s phone. The phone was offline, so this reached Medify at ` +
        `${formatAlertTime(need(payload, 'received_at'), timeZone)}.`
      : `${told}.`
  return `${p} has now confirmed the dose. ${body}`
}

function pairingText(noticeKind, payload) {
  const say = PAIRING[noticeKind]
  if (!say) throw new Error(`sms copy: unknown notice kind "${noticeKind}"`)
  return say(payload)
}

/**
 * The text for one message from claim_sms_batch.
 *
 * @param {{ kind: string, notice_kind?: string | null, payload: object, timezone: string }} message
 */
export function smsText(message) {
  const payload = message?.payload
  if (!payload || typeof payload !== 'object') throw new Error('sms copy: the message has no payload')
  const timeZone = message.timezone || 'Asia/Manila'
  switch (message.kind) {
    case 'due_prompt':
      return PREFIX + promptText(payload, timeZone)
    case 'companion_alert':
      return PREFIX + companionAlertText(payload, timeZone)
    case 'alert_followup':
      return PREFIX + followupText(payload, timeZone)
    case 'pairing_notice':
      return PREFIX + pairingText(message.notice_kind, payload)
    default:
      throw new Error(`sms copy: unknown kind "${message.kind}"`)
  }
}
