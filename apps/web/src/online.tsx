import { useSyncExternalStore } from 'react';
import { useT, type Key } from './i18n';

/** Quem está online agora, recebido pela conexão da própria pessoa. Nulo enquanto não chegou (ou para visitante). */
let users: Record<string, string> | null = null;
const listeners = new Set<() => void>();
export function setOnline(next: Record<string, string> | null) {
  users = next;
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
/** `undefined`: ainda não se sabe, então nada aparece. */
export const useOnline = (id: string | undefined) =>
  useSyncExternalStore(subscribe, () => (users && id ? (users[id] ?? 'offline') : undefined));

const COLOR: Record<string, string> = { online: '#4ade53', offline: '#ff5c57', invisible: '#8b968c' };
const colorOf = (p: string) => COLOR[p] ?? '#ffd166';

/** Online é cheia, offline é vazada: dá para distinguir sem depender só da cor. */
export function Dot({
  presence,
  size = 10,
  className = '',
}: {
  presence: string;
  size?: number;
  className?: string;
}) {
  const color = colorOf(presence);
  const hollow = presence === 'offline' || presence === 'invisible';
  return (
    <span
      aria-hidden
      data-presence={presence}
      className={`inline-block shrink-0 rounded-full ${className}`}
      style={{
        width: size,
        height: size,
        background: hollow ? 'var(--color-coal)' : color,
        border: hollow ? `${Math.max(2, size * 0.24)}px solid ${color}` : undefined,
      }}
    />
  );
}
/** Bolinha ao lado de um nome que aparece sem foto. */
export function NameDot({ id }: { id: string }) {
  const presence = useOnline(id);
  return presence ? <Dot presence={presence} size={9} className="mr-1.5" /> : null;
}
export function StatusTag({ presence }: { presence: string }) {
  const t = useT();
  const color = colorOf(presence);
  return (
    <span
      data-testid="status"
      className="inline-flex items-center gap-2 rounded-full border px-3 py-0.5 text-sm font-medium"
      style={{ color, borderColor: `${color}66`, background: `${color}1f` }}
    >
      <Dot presence={presence} size={9} />
      {t(`p_${presence}` as Key)}
    </span>
  );
}
