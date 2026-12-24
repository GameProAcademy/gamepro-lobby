import { LOCALES, type Locale, type NotificationCategory } from './index';

/** Frase de cada aviso, para a tela e para o aparelho. Colunas na ordem de LOCALES: pt-BR, pt-PT, en, es, fr. */
export const NOTICES = {
  n_mention: ['mencionou você', 'mencionou-te', 'mentioned you', 'te mencionó', 'vous a mentionné'],
  n_reply: ['respondeu', 'respondeu', 'replied', 'respondió', 'a répondu'],
  n_solution: [
    'marcou sua resposta como solução',
    'marcou a tua resposta como solução',
    'marked your reply as the solution',
    'marcó tu respuesta como solución',
    'a choisi votre réponse comme solution',
  ],
  n_reaction: [
    'reagiu ao que você publicou',
    'reagiu ao que publicaste',
    'reacted to your post',
    'reaccionó a tu publicación',
    'a réagi à votre publication',
  ],
  n_friend: [
    'quer ser seu amigo',
    'quer ser teu amigo',
    'wants to be your friend',
    'quiere ser tu amigo',
    'veut être votre ami',
  ],
  n_friend_ok: [
    'aceitou seu pedido de amizade',
    'aceitou o teu pedido de amizade',
    'accepted your friend request',
    'aceptó tu solicitud',
    'a accepté votre demande',
  ],
  n_invite: [
    'aprovou sua entrada',
    'aprovou a tua entrada',
    'approved your request to join',
    'aprobó tu entrada',
    'a approuvé votre demande',
  ],
  n_event: [
    'cancelou um evento',
    'cancelou um evento',
    'canceled an event',
    'canceló un evento',
    'a annulé un événement',
  ],
  n_lfg: [
    'quer entrar no seu time',
    'quer entrar na tua equipa',
    'wants to join your team',
    'quiere unirse a tu equipo',
    'veut rejoindre votre équipe',
  ],
  n_lfg_yes: [
    'aceitou você no time',
    'aceitou-te na equipa',
    'accepted you on the team',
    'te aceptó en el equipo',
    'vous a accepté dans l’équipe',
  ],
  n_lfg_no: [
    'escolheu outra pessoa para o time',
    'escolheu outra pessoa para a equipa',
    'picked someone else for the team',
    'eligió a otra persona para el equipo',
    'a choisi quelqu’un d’autre',
  ],
  n_message: [
    'mandou uma mensagem',
    'enviou uma mensagem',
    'sent you a message',
    'te envió un mensaje',
    'vous a envoyé un message',
  ],
  n_moderation: [
    'Aviso da moderação',
    'Aviso da moderação',
    'Notice from moderation',
    'Aviso de moderación',
    'Avis de la modération',
  ],
  n_mod_suspend: [
    'Sua conta foi suspensa',
    'A tua conta foi suspensa',
    'Your account was suspended',
    'Tu cuenta fue suspendida',
    'Votre compte a été suspendu',
  ],
  n_mod_restore: [
    'Sua suspensão terminou',
    'A tua suspensão terminou',
    'Your suspension ended',
    'Tu suspensión terminó',
    'Votre suspension est levée',
  ],
  n_mod_ban: [
    'Você foi banido de uma comunidade',
    'Foste banido de uma comunidade',
    'You were banned from a community',
    'Te expulsaron de forma permanente de una comunidad',
    'Vous avez été banni d’une communauté',
  ],
  n_mod_appeal_accepted: [
    'Seu recurso foi aceito',
    'O teu recurso foi aceite',
    'Your appeal was accepted',
    'Tu apelación fue aceptada',
    'Votre recours a été accepté',
  ],
  n_mod_appeal_denied: [
    'Seu recurso foi negado',
    'O teu recurso foi recusado',
    'Your appeal was denied',
    'Tu apelación fue rechazada',
    'Votre recours a été refusé',
  ],
  n_mod_xp: [
    'A equipe ajustou seu XP',
    'A equipa ajustou o teu XP',
    'The team adjusted your XP',
    'El equipo ajustó tu XP',
    'L’équipe a ajusté votre XP',
  ],
  n_mod_queue_report: [
    'Nova denúncia para analisar',
    'Nova denúncia para analisar',
    'New report to review',
    'Nueva denuncia por revisar',
    'Nouveau signalement à examiner',
  ],
  n_mod_queue_appeal: [
    'Novo recurso para analisar',
    'Novo recurso para analisar',
    'New appeal to review',
    'Nueva apelación por revisar',
    'Nouveau recours à examiner',
  ],
  n_mod_community_remove: [
    'Sua comunidade foi removida',
    'A tua comunidade foi removida',
    'Your community was removed',
    'Tu comunidad fue eliminada',
    'Votre communauté a été supprimée',
  ],
  n_mod_community_restore: [
    'Sua comunidade voltou',
    'A tua comunidade voltou',
    'Your community is back',
    'Tu comunidad volvió',
    'Votre communauté est de retour',
  ],
  n_push_test: [
    'Funcionou: os avisos chegam neste aparelho.',
    'Funcionou: os avisos chegam a este aparelho.',
    'It works: notifications reach this device.',
    'Funcionó: los avisos llegan a este dispositivo.',
    'Ça marche : les notifications arrivent sur cet appareil.',
  ],
  n_mod_ops_alert: [
    'O Lobby precisa de atenção: veja a Saúde no painel',
    'O Lobby precisa de atenção: vê a Saúde no painel',
    'The Lobby needs attention: check Health in the panel',
    'El Lobby necesita atención: mira Salud en el panel',
    'Le Lobby demande votre attention : voyez Santé dans le panneau',
  ],
  n_event_moved: [
    'mudou o horário de um evento',
    'mudou a hora de um evento',
    'changed the time of an event',
    'cambió la hora de un evento',
    'a changé l’heure d’un événement',
  ],
  n_mod_role: [
    'Sua função na equipe mudou',
    'A tua função na equipa mudou',
    'Your staff role changed',
    'Tu función en el equipo cambió',
    'Votre rôle dans l’équipe a changé',
  ],
  n_mod_report_reviewed: [
    'Analisamos sua denúncia',
    'Analisámos a tua denúncia',
    'We reviewed your report',
    'Revisamos tu denuncia',
    'Nous avons examiné votre signalement',
  ],
  n_group: [
    'colocou você em um grupo',
    'adicionou-te a um grupo',
    'added you to a group',
    'te añadió a un grupo',
    'vous a ajouté à un groupe',
  ],
  n_event_soon: [
    'Seu evento está para começar',
    'O teu evento está prestes a começar',
    'Your event is about to start',
    'Tu evento está por empezar',
    'Votre événement va commencer',
  ],
  n_event_invite: [
    'convidou você para um evento',
    'convidou-te para um evento',
    'invited you to an event',
    'te invitó a un evento',
    'vous a invité à un événement',
  ],
  n_event_off: [
    'cancelou um evento',
    'cancelou um evento',
    'canceled an event',
    'canceló un evento',
    'a annulé un événement',
  ],
  n_team_invite: [
    'convidou você para uma equipe',
    'convidou-te para uma equipa',
    'invited you to a team',
    'te invitó a un equipo',
    'vous a invité dans une équipe',
  ],
  n_team_join: [
    'entrou na sua equipe',
    'entrou na tua equipa',
    'joined your team',
    'entró en tu equipo',
    'a rejoint votre équipe',
  ],
  n_team_no: [
    'não vai entrar na equipe desta vez',
    'não vai entrar na equipa desta vez',
    'can’t join your team this time',
    'no entrará en el equipo esta vez',
    'ne rejoindra pas votre équipe cette fois',
  ],
  n_watch: [
    'chamou você para assistir junto',
    'chamou-te para verem juntos',
    'invited you to watch together',
    'te invitó a ver algo juntos',
    'vous invite à regarder ensemble',
  ],
  n_achievement: [
    'Você desbloqueou uma conquista',
    'Desbloqueaste uma conquista',
    'You unlocked an achievement',
    'Desbloqueaste un logro',
    'Vous avez débloqué un succès',
  ],
} satisfies Record<string, readonly [string, string, string, string, string]>;
export type NoticeKey = keyof typeof NOTICES;

export function noticeKey(n: { category: NotificationCategory; data: Record<string, unknown> }): NoticeKey {
  const { category, data } = n;
  const mod = `n_mod_${String(data.action)}`;
  if (category === 'moderation') return mod in NOTICES ? (mod as NoticeKey) : 'n_moderation';
  if (category === 'event')
    return data.soon
      ? 'n_event_soon'
      : data.invited
        ? 'n_event_invite'
        : data.moved
          ? 'n_event_moved'
          : data.canceled
            ? 'n_event_off'
            : 'n_event';
  if (category === 'message' && data.group) return 'n_group';
  if (category === 'friend' && data.accepted) return 'n_friend_ok';
  if (category === 'reply' && data.solution) return 'n_solution';
  if (category === 'lfg' && data.team)
    return data.team === 'invite' ? 'n_team_invite' : data.team === 'join' ? 'n_team_join' : 'n_team_no';
  if (category === 'lfg' && 'accepted' in data) return data.accepted ? 'n_lfg_yes' : 'n_lfg_no';
  return `n_${category}`;
}
export const noticeText = (locale: Locale, n: Parameters<typeof noticeKey>[0]): string =>
  NOTICES[noticeKey(n)][LOCALES.indexOf(locale)] ?? NOTICES[noticeKey(n)][2];
