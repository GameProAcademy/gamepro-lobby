/** Arquivo iCalendar (RFC 5545) de um evento, para Google, Apple e Outlook. */
export function calendarFile(
  e: {
    id: string;
    title: string;
    description: string;
    starts_at: Date;
    ends_at: Date;
    canceled_at: Date | null;
  },
  origin: string,
) {
  const text = (s: string) =>
    s
      .replace(/[\\;,]/g, '\\$&')
      .replace(/\r\n|\r|\n/g, '\\n')
      // Outros caracteres de controle não são permitidos no formato.
      .replace(/\p{Cc}/gu, '');
  const time = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const url = `${origin}/events/${e.id}`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//GamePro//Lobby//PT',
    'BEGIN:VEVENT',
    `UID:${e.id}@lobby.gamepro.gg`,
    `DTSTAMP:${time(new Date())}`,
    `DTSTART:${time(e.starts_at)}`,
    `DTEND:${time(e.ends_at)}`,
    `SUMMARY:${text(e.title)}`,
    `DESCRIPTION:${text(`${e.description}\n\n${url}`.trim())}`,
    `URL:${url}`,
    `STATUS:${e.canceled_at ? 'CANCELLED' : 'CONFIRMED'}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${text(e.title)}`,
    'TRIGGER:-PT15M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}
/** Linhas de até 75 bytes, sem partir um caractere ao meio. */
function fold(line: string) {
  const size = new TextEncoder();
  let out = '',
    used = 0;
  for (const ch of line) {
    const n = size.encode(ch).length;
    if (used + n > 74) {
      out += '\r\n ';
      used = 1;
    }
    out += ch;
    used += n;
  }
  return out;
}
