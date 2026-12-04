import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import {
  normalizeStudioLocale,
  studioCatalogs,
  studioTranslate,
} from '../../apps/studio-ui/src/localization.js';

describe('Studio localization', () => {
  it('migrates old preferences and maps BCP 47 region and script variants', () => {
    expect(['zh', 'zh-Hant-HK', 'zh-TW', 'zh-Hans-SG', 'en', 'pt-PT', 'es-419', 'ja-JP', 'ko-KR', 'ru-RU', 'de-DE']
      .map(normalizeStudioLocale))
      .toEqual(['zh-Hans', 'zh-Hant', 'zh-Hant', 'zh-Hans', 'en', 'pt-BR', 'es', 'ja', 'ko', 'ru', undefined]);
  });

  it('formats full dynamic messages without altering identifiers', () => {
    const t = studioTranslate('ru');
    expect(t('已加载工程 {name}', 'Loaded project {name}', { name: 'My_{custom}.audproj' }))
      .toBe('Проект загружен: My_{custom}.audproj');
    expect(t('已导入音频文件：{count}', 'Audio files imported: {count}', { count: 1000 }))
      .toBe(`Импортировано аудиофайлов: ${new Intl.NumberFormat('ru').format(1000)}`);
    expect(t('未知', 'Missing entry')).toBe('Missing entry');
  });

  it('covers all literal Studio messages with the same interpolation variables', () => {
    const studio = new URL('../../apps/studio-ui/src/', import.meta.url);
    const sources = readdirSync(studio).filter((file) => file.endsWith('.tsx') || file === 'terminology.ts');
    const messages = new Map([['Project ready', '工程已就绪']]);
    for (const file of sources) {
      const code = readFileSync(new URL(file, studio), 'utf8');
      const source = ts.createSourceFile(file, code, ts.ScriptTarget.ESNext, true);
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          const args = node.expression.text === 't'
            ? node.arguments
            : node.expression.text === 'setStatus' && node.arguments[0] && ts.isArrayLiteralExpression(node.arguments[0])
              ? node.arguments[0].elements
              : undefined;
          const [zh, en] = args ?? [];
          if (zh && en && ts.isStringLiteral(zh) && ts.isStringLiteral(en)) {
            messages.set(en.text, zh.text);
          }
        }
        node.forEachChild(visit);
      };
      source.forEachChild(visit);
    }
    const variables = (value: string) => (value.match(/\{[a-zA-Z]+\}/g) ?? []).sort();
    for (const [locale, catalog] of Object.entries(studioCatalogs)) {
      expect(Object.keys(catalog).sort(), locale).toEqual([...messages.keys()].sort());
      for (const [en, zh] of messages) {
        expect(catalog[en]?.trim(), `${locale}: ${en}`).toBeTruthy();
        expect(variables(catalog[en]!), `${locale}: ${en}`).toEqual(variables(en));
        expect(variables(zh), `zh-Hans: ${en}`).toEqual(variables(en));
      }
    }
  });
});
