import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { draftPersonFields } from '../src/utils/recipientDraft.js';

const docRows = (form) => draftPersonFields({ lrNone: true, ...form })[1]
  .filter((x) => x.g === 'Документ, удостоверяющий личность' && (x.l === 'Серия' || x.l === 'Номер'))
  .map((x) => [x.l, x.ok]);

describe('Документ реабилитанта в черновике', () => {
  it('российское свидетельство: серия обязательна, номер ровно 6 цифр', () => {
    assert.deepEqual(docRows({ rDocType: 'birth', rDocSeries: '', rDocNum: '1234567' }), [['Серия', false], ['Номер', false]]);
    assert.deepEqual(docRows({ rDocType: 'birth', rDocSeries: 'IV-АБ', rDocNum: '123456' }), [['Серия', true], ['Номер', true]]);
  });

  it('иностранное свидетельство: серии может не быть, номер любой длины', () => {
    assert.deepEqual(docRows({ rDocType: 'birth', rDocForeign: true, rDocSeries: '', rDocNum: '1234567' }), [['Серия', true], ['Номер', true]]);
    assert.deepEqual(docRows({ rDocType: 'birth', rDocForeign: true, rDocSeries: '', rDocNum: '' }), [['Серия', true], ['Номер', false]]);
  });

  it('отметка «за рубежом» не действует на паспорт', () => {
    assert.deepEqual(docRows({ rDocType: 'passport', rDocForeign: true, rDocSeries: '', rDocNum: '1234567' }), [['Серия', false], ['Номер', false]]);
  });

  it('число полей шага не меняется от отметки', () => {
    const base = { rDocType: 'birth', rDocSeries: '', rDocNum: '' };
    assert.equal(draftPersonFields(base)[1].length, draftPersonFields({ ...base, rDocForeign: true })[1].length);
  });
});
