import { describe, expect, it } from 'vitest'

import { groupPorts, isGroupOpen, portGroupOf, portPieces, portTitle, readGroupChoices, writeGroupChoices, type PortLike } from './portGroups'

const port = (name: string, kind: string, extra: Partial<PortLike> = {}): PortLike => ({ name, kind, off: false, ...extra })

describe('portGroups', () => {
  describe('portGroupOf', () => {
    it.each([
      ['relay', 'relay'],
      ['motor', 'motor'],
      ['led_strip', 'leds'],
      ['led_segment', 'leds'],
      ['moving_head', 'moving_head'],
      ['audio', 'audio'],
      ['sensor', 'sensor'],
      ['gpio_expander', 'gpio_expander'],
      ['laser', 'other'],
      ['', 'other'],
    ])('puts %s in %s', (kind, group) => {
      expect(portGroupOf(kind)).toBe(group)
    })
  })

  describe('portTitle / portPieces', () => {
    it('names the port by its pieces', () => {
      expect(portTitle(port('Sortida 8', 'relay', { pieces: ['Carnisser', 'Pastor'] }))).toBe('Carnisser · Pastor')
    })

    it.each([[undefined], [[]], [['', '  ']]])('falls back to the port name without pieces (%j)', (pieces) => {
      const p = port('Sortida 8', 'relay', { pieces })
      expect(portPieces(p)).toBe('')
      expect(portTitle(p)).toBe('Sortida 8')
    })
  })

  describe('groupPorts', () => {
    it('returns nothing for no ports', () => {
      expect(groupPorts([])).toEqual([])
    })

    it('orders the groups and skips the empty ones', () => {
      const groups = groupPorts([port('X', 'laser'), port('S', 'sensor'), port('A', 'audio'), port('T', 'led_segment'), port('R', 'relay'), port('L', 'led_strip')])
      expect(groups.map((g) => g.id)).toEqual(['relay', 'leds', 'audio', 'sensor', 'other'])
      expect(groups[1]!.ports.map((p) => p.name)).toEqual(['L', 'T'])
    })

    it('puts the ports with pieces first, by piece, then the free ones in natural order', () => {
      const [relays] = groupPorts([
        port('Sortida 10', 'relay'),
        port('Sortida 2', 'relay'),
        port('Sortida 7', 'relay', { pieces: ['Pastor'] }),
        port('Sortida 1', 'relay', { pieces: ['Àngel'] }),
      ])
      expect(relays!.ports.map((p) => p.name)).toEqual(['Sortida 1', 'Sortida 7', 'Sortida 2', 'Sortida 10'])
    })

    it('breaks a tie between ports of the same piece by port name', () => {
      const [relays] = groupPorts([port('B', 'relay', { pieces: ['Pastor'] }), port('A', 'relay', { pieces: ['Pastor'] })])
      expect(relays!.ports.map((p) => p.name)).toEqual(['A', 'B'])
    })

    it('counts the cut ports and the ports with pieces', () => {
      const [relays] = groupPorts([port('A', 'relay', { off: true }), port('B', 'relay', { pieces: ['Pastor'], off: true }), port('C', 'relay')])
      expect(relays).toMatchObject({ cut: 2, withPieces: 1 })
    })

    it('does not reorder the list it is given', () => {
      const hardware = [port('B', 'relay'), port('A', 'relay')]
      groupPorts(hardware)
      expect(hardware.map((p) => p.name)).toEqual(['B', 'A'])
    })
  })

  describe('isGroupOpen', () => {
    const none = new Set<string>()
    const group = (ports: PortLike[]) => groupPorts(ports)[0]!

    it('opens the groups with pieces before any choice', () => {
      expect(isGroupOpen(group([port('A', 'relay', { pieces: ['Pastor'] })]), none, {})).toBe(true)
      expect(isGroupOpen(group([port('A', 'relay')]), none, {})).toBe(false)
    })

    it('follows the choice of the user', () => {
      expect(isGroupOpen(group([port('A', 'relay', { pieces: ['Pastor'] })]), none, { relay: false })).toBe(false)
      expect(isGroupOpen(group([port('A', 'relay')]), none, { relay: true })).toBe(true)
    })

    it('never hides a cut port', () => {
      expect(isGroupOpen(group([port('A', 'relay', { off: true })]), none, { relay: false })).toBe(true)
    })

    it('never hides a port under test', () => {
      expect(isGroupOpen(group([port('A', 'relay')]), new Set(['A']), { relay: false })).toBe(true)
      expect(isGroupOpen(group([port('A', 'relay')]), new Set(['B']), { relay: false })).toBe(false)
    })
  })

  describe('readGroupChoices / writeGroupChoices', () => {
    const memory = () => {
      const data = new Map<string, string>()
      return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
    }

    it('round-trips the choices', () => {
      const storage = memory()
      writeGroupChoices(storage, 'k', { relay: false, leds: true })
      expect(readGroupChoices(storage, 'k')).toEqual({ relay: false, leds: true })
      expect(readGroupChoices(storage, 'other')).toEqual({})
    })

    it.each([['not json'], ['[true]'], ['"text"'], ['null']])('ignores unreadable content (%s)', (raw) => {
      expect(readGroupChoices({ getItem: () => raw }, 'k')).toEqual({})
    })

    it('keeps only known groups with boolean values', () => {
      expect(readGroupChoices({ getItem: () => '{"relay":true,"motor":"yes","laser":true}' }, 'k')).toEqual({ relay: true })
    })

    it('survives a missing or failing storage', () => {
      expect(readGroupChoices(undefined, 'k')).toEqual({})
      expect(readGroupChoices({ getItem: () => { throw new Error('denied') } }, 'k')).toEqual({})
      expect(() => writeGroupChoices(undefined, 'k', {})).not.toThrow()
      expect(() => writeGroupChoices({ setItem: () => { throw new Error('full') } }, 'k', { relay: true })).not.toThrow()
    })
  })
})
