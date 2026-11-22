import { describe, expect, it } from 'vitest'

import {
  applyEnemyChampionsToQuerySlots,
  collectAugmentIds,
  collectEnemyChampions,
  createEmptyQuerySlots,
  fillChampionQuerySlots,
  queryKiwiChampionHexAppearance,
  syncQuerySlotsWithMatch,
  toKiwiHexGame,
  type KiwiHexGame
} from './kiwi-champion-hex-stats'

const SELF = 'self-puuid'

function game(overrides: Partial<KiwiHexGame> & { gameId: number }): KiwiHexGame {
  return {
    participants: [],
    ...overrides
  }
}

describe('collectAugmentIds', () => {
  it('keeps only positive augment ids', () => {
    expect(
      collectAugmentIds({
        playerAugment1: 1250,
        playerAugment2: 0,
        playerAugment3: 2100,
        playerAugment4: undefined,
        playerAugment5: -1,
        playerAugment6: 0
      })
    ).toEqual([1250, 2100])
  })
})

describe('toKiwiHexGame', () => {
  it('accepts kiwi queue games and drops others', () => {
    const kiwi = toKiwiHexGame({
      gameId: 1,
      queueId: 2400,
      participants: [
        {
          puuid: SELF,
          teamId: 100,
          championId: 126,
          playerAugment1: 1250,
          playerAugment2: 0
        }
      ]
    })

    expect(kiwi).toEqual({
      gameId: 1,
      participants: [
        {
          puuid: SELF,
          teamId: 100,
          championId: 126,
          augments: [1250]
        }
      ]
    })

    expect(
      toKiwiHexGame({
        gameId: 2,
        queueId: 420,
        gameMode: 'CLASSIC',
        participants: []
      })
    ).toBeNull()
  })
})

describe('queryKiwiChampionHexAppearance', () => {
  const jayce = 126
  const hex = 1250

  const allyHasBoth = game({
    gameId: 1,
    participants: [
      { puuid: SELF, teamId: 100, championId: 1, augments: [hex] },
      { puuid: 'ally', teamId: 100, championId: jayce, augments: [] },
      { puuid: 'enemy', teamId: 200, championId: 99, augments: [hex] }
    ]
  })

  const enemyHasBoth = game({
    gameId: 2,
    participants: [
      { puuid: SELF, teamId: 100, championId: 1, augments: [] },
      { puuid: 'ally', teamId: 100, championId: 2, augments: [hex] },
      { puuid: 'enemy-jayce', teamId: 200, championId: jayce, augments: [hex] }
    ]
  })

  const hexOnlyOnEnemy = game({
    gameId: 3,
    participants: [
      { puuid: SELF, teamId: 100, championId: jayce, augments: [] },
      { puuid: 'enemy', teamId: 200, championId: 99, augments: [hex] }
    ]
  })

  const noSelf = game({
    gameId: 4,
    participants: [{ puuid: 'other', teamId: 100, championId: jayce, augments: [hex] }]
  })

  const enemyChampionWithoutHexTeammateHasHex = game({
    gameId: 5,
    participants: [
      { puuid: SELF, teamId: 100, championId: 1, augments: [] },
      { puuid: 'enemy-jayce', teamId: 200, championId: jayce, augments: [] },
      { puuid: 'enemy-other', teamId: 200, championId: 99, augments: [hex] }
    ]
  })

  it('returns a null rate when there is no sample', () => {
    expect(
      queryKiwiChampionHexAppearance([], {
        selfPuuid: SELF,
        championId: jayce,
        augmentId: hex,
        side: 'both'
      })
    ).toEqual({
      scannedGames: 0,
      sampleGames: 0,
      appearanceGames: 0,
      appearanceRate: null
    })
  })

  it('counts how often the enemy champion picked the hex', () => {
    expect(
      queryKiwiChampionHexAppearance(
        [allyHasBoth, enemyHasBoth, hexOnlyOnEnemy, noSelf, enemyChampionWithoutHexTeammateHasHex],
        {
          selfPuuid: SELF,
          championId: jayce,
          augmentId: hex,
          side: 'enemy'
        }
      )
    ).toEqual({
      scannedGames: 4,
      sampleGames: 2,
      appearanceGames: 1,
      appearanceRate: 1 / 2
    })
  })

  it('counts how often the ally champion picked the hex', () => {
    expect(
      queryKiwiChampionHexAppearance([allyHasBoth, enemyHasBoth, hexOnlyOnEnemy], {
        selfPuuid: SELF,
        championId: jayce,
        augmentId: hex,
        side: 'ally'
      })
    ).toEqual({
      scannedGames: 3,
      sampleGames: 2,
      appearanceGames: 0,
      appearanceRate: 0
    })
  })

  it('counts either side for both', () => {
    expect(
      queryKiwiChampionHexAppearance([allyHasBoth, enemyHasBoth, hexOnlyOnEnemy], {
        selfPuuid: SELF,
        championId: jayce,
        augmentId: hex,
        side: 'both'
      })
    ).toEqual({
      scannedGames: 3,
      sampleGames: 3,
      appearanceGames: 1,
      appearanceRate: 1 / 3
    })
  })

  it('does not count a hex taken by a different player on the same side', () => {
    expect(
      queryKiwiChampionHexAppearance([enemyChampionWithoutHexTeammateHasHex], {
        selfPuuid: SELF,
        championId: jayce,
        augmentId: hex,
        side: 'enemy'
      })
    ).toEqual({
      scannedGames: 1,
      sampleGames: 1,
      appearanceGames: 0,
      appearanceRate: 0
    })
  })
})

describe('collectEnemyChampions', () => {
  const teams = {
    'TEAM-100': ['self-puuid', 'ally-1', 'ally-2', 'ally-3', 'ally-4'],
    'TEAM-200': ['e1', 'e2', 'e3', 'e4', 'e5']
  }
  const selections = {
    'self-puuid': 1,
    'ally-1': 2,
    e1: 22,
    e2: 51,
    e3: 81,
    e4: 0,
    e5: 157
  }

  it('returns an empty list without a self puuid or team', () => {
    expect(collectEnemyChampions(null, teams, selections)).toEqual([])
    expect(collectEnemyChampions('missing', teams, selections)).toEqual([])
  })

  it('lists enemy champions and skips unpicked ones', () => {
    expect(collectEnemyChampions('self-puuid', teams, selections)).toEqual([
      { puuid: 'e1', championId: 22 },
      { puuid: 'e2', championId: 51 },
      { puuid: 'e3', championId: 81 },
      { puuid: 'e5', championId: 157 }
    ])
  })

  it('prefers two-sided teams over TEAM-ALL', () => {
    const mixed = {
      'TEAM-ALL': ['self-puuid', 'ally-1', 'e1', 'e2'],
      'TEAM-100': ['self-puuid', 'ally-1'],
      'TEAM-200': ['e1', 'e2']
    }
    const selections = {
      'self-puuid': 1,
      'ally-1': 2,
      e1: 22,
      e2: 51
    }

    expect(collectEnemyChampions('self-puuid', mixed, selections)).toEqual([
      { puuid: 'e1', championId: 22 },
      { puuid: 'e2', championId: 51 }
    ])
  })
})

describe('fillChampionQuerySlots', () => {
  it('fills up to five slots and pads with null', () => {
    expect(fillChampionQuerySlots([])).toEqual([null, null, null, null, null])
    expect(fillChampionQuerySlots([{ puuid: 'e1', championId: 22 }])).toEqual([
      22,
      null,
      null,
      null,
      null
    ])
    expect(
      fillChampionQuerySlots([
        { puuid: 'e1', championId: 22 },
        { puuid: 'e2', championId: 51 },
        { puuid: 'e3', championId: 81 },
        { puuid: 'e4', championId: 157 },
        { puuid: 'e5', championId: 99 },
        { puuid: 'e6', championId: 1 }
      ])
    ).toEqual([22, 51, 81, 157, 99])
  })
})

describe('applyEnemyChampionsToQuerySlots', () => {
  it('fills five champion slots and keeps existing hexes', () => {
    const slots = createEmptyQuerySlots()
    slots[0].augmentIds = [1250, 2100, null, 1301]

    const next = applyEnemyChampionsToQuerySlots(slots, [
      { puuid: 'e1', championId: 22 },
      { puuid: 'e2', championId: 51 }
    ])

    expect(next).toHaveLength(5)
    expect(next.map((slot) => slot.championId)).toEqual([22, 51, null, null, null])
    expect(next[0].augmentIds).toEqual([1250, 2100, null, 1301])
    expect(next[1].augmentIds).toEqual([null, null, null, null])
  })
})


describe('syncQuerySlotsWithMatch', () => {
  it('keeps one query when no match is running', () => {
    const slots = createEmptyQuerySlots()
    slots[0].championId = 22
    slots[0].augmentIds = [1250, null, null, null]
    slots[1].championId = 51

    const next = syncQuerySlotsWithMatch(slots, [], false)

    expect(next).toHaveLength(1)
    expect(next[0].championId).toBe(22)
    expect(next[0].augmentIds).toEqual([1250, null, null, null])
  })

  it('expands to five query slots while a match is running', () => {
    const slots = createEmptyQuerySlots(1)
    slots[0].championId = 22
    slots[0].augmentIds = [1250, null, null, 1301]

    const next = syncQuerySlotsWithMatch(slots, [], true)

    expect(next).toHaveLength(5)
    expect(next[0].championId).toBe(22)
    expect(next[0].augmentIds).toEqual([1250, null, null, 1301])
    expect(next.slice(1).map((slot) => slot.championId)).toEqual([null, null, null, null])
  })

  it('fills five enemy champions when they appear', () => {
    const slots = createEmptyQuerySlots(1)
    slots[0].augmentIds = [1250, 2100, null, null]

    const next = syncQuerySlotsWithMatch(
      slots,
      [
        { puuid: 'e1', championId: 22 },
        { puuid: 'e2', championId: 51 },
        { puuid: 'e3', championId: 81 },
        { puuid: 'e4', championId: 157 },
        { puuid: 'e5', championId: 99 }
      ],
      true
    )

    expect(next).toHaveLength(5)
    expect(next.map((slot) => slot.championId)).toEqual([22, 51, 81, 157, 99])
    expect(next[0].augmentIds).toEqual([1250, 2100, null, null])
  })
})
