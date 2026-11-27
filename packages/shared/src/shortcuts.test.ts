import { describe, expect, it } from 'vitest';
import {
  findMatchingShortcut,
  isEditableTarget,
  matchesShortcut,
  POS_SHORTCUTS,
  POS_SHORTCUT_LIST,
  type ShortcutId,
} from './shortcuts';

describe('Catálogo POS_SHORTCUTS', () => {
  it('incluye todos los atajos requeridos con metadata completa en español', () => {
    const expectedIds: ShortcutId[] = [
      'TOGGLE_HELP',
      'FOCUS_SEARCH',
      'HOLD_OR_VIEW_TICKETS',
      'CLEAR_CART',
      'CHECKOUT',
      'OPEN_COMMAND_PALETTE',
      'OPEN_SHORTCUTS_SHEET',
      'CLOSE_OVERLAY',
    ];

    expect(POS_SHORTCUT_LIST.map((s) => s.id)).toEqual(expectedIds);
    for (const def of POS_SHORTCUT_LIST) {
      expect(def.tecla.trim().length).toBeGreaterThan(0);
      expect(def.teclas.length).toBeGreaterThanOrEqual(1);
      expect(def.etiqueta.trim().length).toBeGreaterThan(2);
      expect(def.descripcion.trim().length).toBeGreaterThan(8);
      expect(['CAJA', 'NAVEGACION', 'AYUDA']).toContain(def.categoria);
    }
    expect(POS_SHORTCUTS.CHECKOUT.teclas).toEqual(['F12', 'Ctrl+Enter']);
  });
});

describe('isEditableTarget', () => {
  it('detecta input, textarea, select y contenteditable', () => {
    expect(isEditableTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'input' })).toBe(true);
    expect(isEditableTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isEditableTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', contentEditable: 'true' })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', contentEditable: '' })).toBe(true);
    expect(
      isEditableTarget({
        tagName: 'DIV',
        getAttribute: (attr: string) => (attr === 'contenteditable' ? '' : null),
      })
    ).toBe(true);
    expect(
      isEditableTarget({
        tagName: 'SPAN',
        closest: (sel: string) => (sel.includes('contenteditable') ? { tagName: 'DIV' } : null),
      })
    ).toBe(true);
  });

  it('retorna false en null, body o elementos no editables', () => {
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget(undefined)).toBe(false);
    expect(isEditableTarget({ tagName: 'BODY' })).toBe(false);
    expect(isEditableTarget({ tagName: 'BUTTON' })).toBe(false);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: false, contentEditable: 'false' })).toBe(false);
  });
});

describe('matchesShortcut', () => {
  it('reconoce F1, F2, F8, F9, F12, Ctrl+Enter, Ctrl+K, ? y Esc', () => {
    expect(matchesShortcut({ key: 'F1' }, 'TOGGLE_HELP')).toBe(true);
    expect(matchesShortcut({ key: 'F2' }, 'FOCUS_SEARCH')).toBe(true);
    expect(matchesShortcut({ key: 'F8' }, 'HOLD_OR_VIEW_TICKETS')).toBe(true);
    expect(matchesShortcut({ key: 'F9' }, 'CLEAR_CART')).toBe(true);
    expect(matchesShortcut({ key: 'F12' }, 'CHECKOUT')).toBe(true);
    expect(matchesShortcut({ key: 'Enter', ctrlKey: true }, 'CHECKOUT')).toBe(true);
    expect(matchesShortcut({ key: 'k', ctrlKey: true }, 'OPEN_COMMAND_PALETTE')).toBe(true);
    expect(matchesShortcut({ key: 'K', ctrlKey: true }, 'OPEN_COMMAND_PALETTE')).toBe(true);
    expect(matchesShortcut({ key: '?', shiftKey: true, target: { tagName: 'BODY' } }, 'OPEN_SHORTCUTS_SHEET')).toBe(
      true
    );
    expect(matchesShortcut({ key: '?', target: { tagName: 'BUTTON' } }, 'OPEN_SHORTCUTS_SHEET')).toBe(true);
    expect(matchesShortcut({ key: 'Escape' }, 'CLOSE_OVERLAY')).toBe(true);
    expect(matchesShortcut({ key: 'Esc' }, 'CLOSE_OVERLAY')).toBe(true);
  });

  it('rechaza modificadores inesperados y eventos IME en composición', () => {
    expect(matchesShortcut({ key: 'k' }, 'OPEN_COMMAND_PALETTE')).toBe(false);
    expect(matchesShortcut({ key: 'k', ctrlKey: true, shiftKey: true }, 'OPEN_COMMAND_PALETTE')).toBe(false);
    expect(matchesShortcut({ key: 'k', altKey: true }, 'OPEN_COMMAND_PALETTE')).toBe(false);
    expect(matchesShortcut({ key: 'Enter' }, 'CHECKOUT')).toBe(false);
    expect(matchesShortcut({ key: 'F12', ctrlKey: true }, 'CHECKOUT')).toBe(false);
    expect(matchesShortcut({ key: 'F2', altKey: true }, 'FOCUS_SEARCH')).toBe(false);
    expect(matchesShortcut({ key: '?', ctrlKey: true }, 'OPEN_SHORTCUTS_SHEET')).toBe(false);
    expect(matchesShortcut({ key: 'F2', isComposing: true }, 'FOCUS_SEARCH')).toBe(false);
  });

  it('bloquea "?" cuando el foco está en input, textarea, select o contenteditable', () => {
    expect(
      matchesShortcut({ key: '?', shiftKey: true, target: { tagName: 'INPUT' } }, 'OPEN_SHORTCUTS_SHEET')
    ).toBe(false);
    expect(
      matchesShortcut({ key: '?', shiftKey: true, target: { tagName: 'TEXTAREA' } }, 'OPEN_SHORTCUTS_SHEET')
    ).toBe(false);
    expect(
      matchesShortcut({ key: '?', target: { tagName: 'SELECT' } }, 'OPEN_SHORTCUTS_SHEET')
    ).toBe(false);
    expect(
      matchesShortcut(
        { key: '?', shiftKey: true, target: { tagName: 'DIV', isContentEditable: true } },
        'OPEN_SHORTCUTS_SHEET'
      )
    ).toBe(false);

    // Las teclas de función y Ctrl+K siguen funcionando aunque el foco esté en el buscador
    expect(matchesShortcut({ key: 'F12', target: { tagName: 'INPUT' } }, 'CHECKOUT')).toBe(true);
    expect(matchesShortcut({ key: 'Enter', ctrlKey: true, target: { tagName: 'INPUT' } }, 'CHECKOUT')).toBe(
      true
    );
    expect(
      matchesShortcut({ key: 'k', ctrlKey: true, target: { tagName: 'INPUT' } }, 'OPEN_COMMAND_PALETTE')
    ).toBe(true);
    expect(matchesShortcut({ key: 'Escape', target: { tagName: 'INPUT' } }, 'CLOSE_OVERLAY')).toBe(true);
  });

  it('findMatchingShortcut devuelve la definición correspondiente o null', () => {
    expect(findMatchingShortcut({ key: 'F8' })?.id).toBe('HOLD_OR_VIEW_TICKETS');
    expect(findMatchingShortcut({ key: '?', target: { tagName: 'INPUT' } })).toBeNull();
    expect(findMatchingShortcut({ key: 'a' })).toBeNull();
  });
});
