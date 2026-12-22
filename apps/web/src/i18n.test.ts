import {
  ACHIEVEMENTS,
  AI_VERDICTS,
  EVENT_KINDS,
  NOTIFICATION_CATEGORIES,
  PERMISSIONS,
  REPORT_REASONS,
  TIERS,
  TOPIC_CATEGORIES,
  XP_RULES,
} from '@lobby/shared';
import { expect, it } from 'vitest';
import { catalog, hasKey } from './i18n';

it('toda chave tem os 5 idiomas preenchidos', () => {
  for (const [key, row] of Object.entries(catalog)) {
    expect(row, key).toHaveLength(5);
    for (const text of row) expect(text.trim(), key).not.toBe('');
  }
});
it('conquistas têm nome e descrição em todos os idiomas', () => {
  for (const a of ACHIEVEMENTS)
    for (const text of catalog[a.id] ?? ['']) expect(text.split('|'), a.id).toHaveLength(2);
});
it('todo valor vindo do servidor tem tradução', () => {
  const keys = [
    ...Object.keys(XP_RULES).map((k) => `x_${k}`),
    ...TIERS.map((t) => `t_${t.id}`),
    ...TOPIC_CATEGORIES.map((c) => `c_${c}`),
    ...EVENT_KINDS.map((k) => `e_${k}`),
    ...PERMISSIONS.map((p) => `can_${p}`),
    ...AI_VERDICTS.map((v) => `v_${v}`),
    ...REPORT_REASONS.map((r) => `r_${r}`),
    ...NOTIFICATION_CATEGORIES.flatMap((n) => [`n_${n}`, `k_${n}`]),
    ...'ai_on ai_off channel_create community_delete community_edit event_cancel game_save invite_create reply_remove report_actioned report_dismissed role_save role_delete topic_flags topic_remove user_suspend user_restore user_role member_approve member_role member_timeout member_kick member_ban member_unban'
      .split(' ')
      .map((a) => `a_${a}`),
  ];
  for (const k of keys) expect(hasKey(k), k).toBe(true);
});
