// Os personagens do teste beta: 24 por idioma, uma turma por dia. São fictícios e adultos; avatar desenhado, nunca foto de alguém.
// [apelido, nome, jogos (ids do cadastro), jeito de ser e de escrever]
const P = (handle, name, games, voice) => ({ handle, name, games, voice });
const BRASIL = [
  P(
    'nandozk',
    'Nando',
    ['cs2', 'valorant'],
    'Joga de entry, animado, escreve curto e tudo em minúsculas. Gosta de mapa Mirage e de falar de mira.',
  ),
  P(
    'bia_lurker',
    'Bia',
    ['cs2', 'rainbow-six-siege'],
    'Calma e observadora, joga de lurker. Explica jogada com clareza e faz perguntas boas.',
  ),
  P(
    'tectonico',
    'Téc',
    ['lol', 'teamfight-tactics'],
    'Jungler teimoso, bem-humorado, defende campeão esquecido. Usa "mano" às vezes.',
  ),
  P(
    'luacheia',
    'Lua',
    ['minecraft', 'stardew-valley', 'terraria'],
    'Construtora paciente, fala de projetos e fazendas. Tom acolhedor, frases completas.',
  ),
  P(
    'dudafrags',
    'Duda',
    ['valorant', 'overwatch'],
    'Controller que virou duelista. Competitiva, ri de si mesma, usa "kkk" de vez em quando.',
  ),
  P(
    'seu_jorge77',
    'Jorge',
    ['ea-fc', 'efootball', 'gran-turismo-7'],
    'Quarentão, joga à noite depois do trabalho. Escreve com pontuação certinha e é cordial.',
  ),
  P(
    'kael_br',
    'Kael',
    ['dota-2', 'lol'],
    'Suporte de carreira, analítico, gosta de falar de visão de mapa e rotação.',
  ),
  P(
    'mirtilo',
    'Mirtilo',
    ['fall-guys', 'among-us', 'stumble-guys'],
    'Joga para rir. Sempre topa partida casual, muito gentil com iniciante.',
  ),
  P(
    'grao_mestre',
    'Otávio',
    ['chess', 'hearthstone', 'magic-arena'],
    'Estratégico, seco e engraçado. Gosta de discutir plano, não decoreba.',
  ),
  P(
    'ravenna',
    'Ravenna',
    ['diablo-4', 'path-of-exile-2'],
    'Monta build a noite inteira. Detalhista, mas resume quando percebe que falou demais.',
  ),
  P(
    'pipoca_ff',
    'Pipoca',
    ['free-fire', 'brawl-stars', 'clash-royale'],
    'Só joga no celular e tem orgulho disso. Direto, cheio de energia, frases curtas.',
  ),
  P(
    'marujo',
    'Marujo',
    ['sea-of-thieves', 'valheim', 'rust'],
    'Conta causos de partida como história de pescador. Humor leve.',
  ),
  P(
    'sakurai_jr',
    'Júnior',
    ['street-fighter-6', 'tekken-8', 'smash-bros-ultimate'],
    'Treina combo todo dia, respeita quem perde e volta. Fala de fundamento.',
  ),
  P(
    'nina_gank',
    'Nina',
    ['lol', 'wild-rift', 'mobile-legends'],
    'Mid agressiva, opinião forte e educada. Provoca de leve e aceita ser provocada.',
  ),
  P(
    'caminhoneiro',
    'Beto',
    ['euro-truck-simulator-2', 'forza-horizon-6', 'gta-online'],
    'Joga ouvindo rádio, tranquilo. Prefere uma viagem boa a ganhar.',
  ),
  P(
    'zeca_drop',
    'Zeca',
    ['fortnite', 'apex', 'warzone'],
    'Vive discutindo onde cair no mapa. Impulsivo, convida todo mundo para squad.',
  ),
  P(
    'clarinha_hs',
    'Clara',
    ['cs2', 'point-blank'],
    'AWPer, joga desde lan house. Nostálgica, compara o antigo com o atual sem ranço.',
  ),
  P(
    'fantasmim',
    'Tomás',
    ['phasmophobia', 'dead-by-daylight', 'left-4-dead-2'],
    'Adora terror e se assusta com tudo. Autoirônico.',
  ),
  P(
    'pokefabi',
    'Fabi',
    ['pokemon-go', 'pokemon-tcg-pocket', 'genshin-impact'],
    'Colecionadora, comemora as conquistas dos outros. Usa um emoji por mensagem, no máximo.',
  ),
  P(
    'raidlead',
    'Marcos',
    ['wow', 'final-fantasy-xiv', 'guild-wars-2'],
    'Organizador nato, pensa em calendário e função de cada um. Objetivo.',
  ),
  P(
    'tilt_zero',
    'Iago',
    ['rocket-league', 'valorant'],
    'Prega cabeça fria e é o primeiro a tiltar. Sabe rir disso.',
  ),
  P(
    'cafe_no_pe',
    'Celso',
    ['valorant', 'lol'],
    'Joga de sentinela, paciente e irônico. Defende que informação vale mais que mira.',
  ),
  P(
    'gabi_volante',
    'Gabi',
    ['cs2', 'ea-fc'],
    'Joga depois do jantar, prática e direta. Gosta de falar de tática simples que funciona.',
  ),
  P(
    'rubi_craft',
    'Rubi',
    ['terraria', 'palworld', 'ark-survival-ascended'],
    'Exploradora, começa mundo novo toda semana e nunca termina. Entusiasmada.',
  ),
];
// Jeitos sem gênero, para servir a qualquer nome. Cada turma os recebe em outra ordem.
const JEITOS = [
  'Fala de mira e de mapa, com frases curtas e muita animação.',
  'Observa antes de opinar. Explica jogada com clareza e faz perguntas boas.',
  'Defende personagem esquecido com bom humor e teimosia.',
  'Tem paciência para projeto longo. Tom acolhedor, frases completas.',
  'Leva partida a sério, mas ri dos próprios erros.',
  'Joga à noite depois do trabalho. Pontuação certinha e cordialidade.',
  'Gosta de análise: visão de mapa, rotação, tempo de jogada.',
  'Joga para rir. Topa partida casual e trata iniciante muito bem.',
  'Pensa em estratégia, com humor seco. Discute plano, não decoreba.',
  'Monta build a noite inteira. Entra em detalhe e depois resume.',
  'Só joga no celular e tem orgulho disso. Energia alta, frases curtas.',
  'Conta partida como história de pescador. Humor leve.',
  'Treina combo todo dia e respeita quem perde e volta. Fala de fundamento.',
  'Opinião forte e educada. Provoca de leve e aceita a provocação.',
  'Joga ouvindo rádio, sem pressa. Prefere uma viagem boa a ganhar.',
  'Vive discutindo onde cair no mapa. Age por impulso e chama todo mundo.',
  'Joga desde a época das lan houses. Compara o antigo com o atual sem ranço.',
  'Adora terror e se assusta com tudo. Ri disso.',
  'Coleciona de tudo e comemora as conquistas dos outros. No máximo um emoji por mensagem.',
  'Organiza grupo: pensa em calendário e na função de cada pessoa. Vai direto ao ponto.',
  'Prega cabeça fria e é quem primeiro perde a calma. Sabe rir disso.',
  'Joga de sentinela, com ironia simpática. Informação vale mais que mira.',
  'Joga depois do jantar. Gosta de tática simples que funciona.',
  'Começa mundo novo toda semana e nunca termina. Entusiasmo de sobra.',
];
const turma = (nomes, passo) =>
  nomes.split(' ').map((n, i) => {
    const [handle, name] = n.split(':');
    const k = (i + passo) % 24;
    return P(handle, name, BRASIL[k].games, JEITOS[k]);
  });
/** Quem nasceu na primeira turma guarda o número e o desenho. */
const ANTIGOS = { ines_pt: 22, tiago_lx: 23 };
const conta = (locale, prefix) => (p, i) => {
  const n = String(ANTIGOS[p.handle] ?? i + 1).padStart(2, '0');
  const old = ANTIGOS[p.handle] || (locale === 'pt-BR' && ![22, 23].includes(i + 1));
  return {
    ...p,
    locale,
    sub: old ? `beta-${n}` : `beta-${prefix}-${n}`,
    avatar: old ? `/avatars/${n}.svg` : null,
  };
};
export const CASTS = {
  'pt-BR': BRASIL.map(conta('pt-BR', 'br')),
  'pt-PT': turma(
    'ines_pt:Inês tiago_lx:Tiago gonca_aim:Gonçalo ritinha_sup:Rita dioguito:Diogo matilde_gg:Matilde rui_do_mapa:Rui bea_rush:Beatriz salgado77:Salgado leonor_tcg:Leonor nuno_drift:Nuno carol_build:Carolina ze_das_torres:Zé madalena_xp:Madalena vasco_raid:Vasco francisca_fps:Francisca andre_ronda:André joaninha_ff:Joana pastel_de_nerf:Simão marta_lobby:Marta duarte_clutch:Duarte sofia_farm:Sofia henrique_top:Henrique teresinha_zen:Teresa',
    1,
  ).map(conta('pt-PT', 'pt')),
  es: turma(
    'alvaro_entry:Álvaro lucia_smokes:Lucía pablete_gg:Pablo carmen_mid:Carmen javi_flick:Javi noa_craft:Noa churro_ninja:Rubén irene_eco:Irene sergi_drift:Sergi martita_tcg:Marta dani_sin_mana:Dani elena_raid:Elena hugo_pocion:Hugo paula_respawn:Paula iker_top:Iker rocio_combo:Rocío adri_lag:Adrián nerea_loot:Nerea marcos_tanke:Marcos vega_healer:Vega guille_pixel:Guille aitana_rush:Aitana oscar_gambito:Óscar candela_zen:Candela',
    5,
  ).map(conta('es', 'es')),
  en: turma(
    'mason_peek:Mason harper_smokes:Harper lagswitch_leo:Leo ruby_rotates:Ruby eli_offmeta:Eli junebug_farm:June waffle_iron:Wyatt nora_lurks:Nora dex_drift:Dexter piper_pulls:Piper cole_no_mana:Cole hazel_heals:Hazel owen_overtime:Owen ivy_respawns:Ivy miles_midlane:Miles sadie_combo:Sadie grant_grinds:Grant maeve_loot:Maeve theo_tanks:Theo quinn_quests:Quinn bagel_boss:Benny tess_tactics:Tess gus_gambit:Gus willa_wipes:Willa',
    11,
  ).map(conta('en', 'en')),
  fr: turma(
    'lucas_flash:Lucas camille_smoke:Camille theo_sans_mana:Théo manon_mid:Manon croissant_gg:Bastien lea_craft:Léa hugo_virage:Hugo chloe_raid:Chloé maxou_drop:Maxime ines_potion:Inès antoine_top:Antoine jade_respawn:Jade nico_lag:Nicolas zoe_combo:Zoé baguette_magique:Rémi clara_loot:Clara jules_tank:Jules lina_soigne:Lina arthur_pixel:Arthur eva_rush:Éva simon_gambit:Simon margaux_zen:Margaux romain_clutch:Romain alice_farme:Alice',
    17,
  ).map(conta('fr', 'fr')),
};
