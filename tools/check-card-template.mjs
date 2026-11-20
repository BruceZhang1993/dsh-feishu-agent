#!/usr/bin/env node
/**
 * Validate a hand-edited Feishu card 2.0 template from the command line.
 *
 * Usage: node tools/check-card-template.mjs <path|-> [--json]
 *
 * This is the terminal companion to the Settings page's inline validation: it
 * reads the same JSON file and reports the same codes, so a template can be
 * checked in an editor or in CI before it is pasted into the plugin.
 *
 * Only Node built-ins are used; this file is not part of the browser bundle.
 *
 * @module dsh-feishu-agent/tools/check-card-template
 */

import { readFileSync } from 'node:fs';
import process from 'node:process';

import { validateCardTemplate } from '../lib/card/validate.js';

const USAGE = `用法：node tools/check-card-template.mjs <path|-> [--json]

  <path>  要校验的卡片模板 JSON 文件路径
  -       从标准输入读取模板
  --json  以 JSON 输出完整校验报告（stdout）

退出码：0 校验通过（可有提醒）；1 校验失败；2 用法错误或读取失败。`;

/**
 * Read and validate one template, then print the report and return an exit code.
 *
 * @param {string[]} argv - arguments after the script name.
 * @returns {number} process exit code: 0 pass, 1 validation errors, 2 usage/read error.
 */
function main(argv) {
  let json = false;
  let file = null;

  for (const arg of argv) {
    if (arg === '--json') {
      json = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      process.stdout.write(`${USAGE}\n`);
      return 0;
    }
    if (arg.startsWith('-') && arg !== '-') {
      usageError(`未知参数：${arg}`);
      return 2;
    }
    if (file !== null) {
      usageError(`只接受一个模板路径，多余参数：${arg}`);
      return 2;
    }
    file = arg;
  }

  if (file === null) {
    usageError('缺少模板文件路径');
    return 2;
  }

  let text;
  try {
    text = file === '-' ? readFileSync(0, 'utf8') : readFileSync(file, 'utf8');
  } catch (error) {
    process.stderr.write(`读取模板失败：${file === '-' ? '标准输入' : file}\n${error.message}\n`);
    return 2;
  }

  const report = validateCardTemplate(text);

  if (json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    printSummary(report);
  }

  return report.ok ? 0 : 1;
}

/**
 * Print the default Chinese summary: one verdict line, one statistics line,
 * then each error and warning in a stable, copy-pasteable form.
 *
 * @param {object} report - result of {@link validateCardTemplate}.
 * @returns {void}
 */
function printSummary(report) {
  const { errors, warnings, stats } = report;
  const counts = warnings.length > 0 ? `，${warnings.length} 条提醒` : '';
  process.stdout.write(
    report.ok ? `模板校验通过${warnings.length > 0 ? `（无错误，有 ${warnings.length} 条提醒）` : '（无错误）'}\n` : `模板校验失败：${errors.length} 个错误${counts}\n`,
  );
  process.stdout.write(
    `字节数 ${stats.bytes} / 30000 · 元素 ${stats.elementCount} · 区块 ${stats.sections.length}${stats.sections.length > 0 ? `（${stats.sections.join('、')}）` : ''} · 占位符 ${stats.placeholders.length}${stats.placeholders.length > 0 ? `（${stats.placeholders.join('、')}）` : ''}\n`,
  );
  for (const issue of errors) process.stdout.write(`${formatIssue('错误', issue)}\n`);
  for (const issue of warnings) process.stdout.write(`${formatIssue('提醒', issue)}\n`);
}

/**
 * Format one issue as `错误 [code] path：message` (the path is omitted when the
 * finding has no single location).
 *
 * @param {'错误'|'提醒'} level - severity label.
 * @param {{ code: string, message: string, path?: string }} issue - finding.
 * @returns {string} one summary line.
 */
function formatIssue(level, issue) {
  const location = issue.path ? ` ${issue.path}` : '';
  return `${level} [${issue.code}]${location}：${issue.message}`;
}

/**
 * Print a usage/read error and the usage text to stderr.
 *
 * @param {string} message - what went wrong.
 * @returns {void}
 */
function usageError(message) {
  process.stderr.write(`${message}\n\n${USAGE}\n`);
}

process.exitCode = main(process.argv.slice(2));
