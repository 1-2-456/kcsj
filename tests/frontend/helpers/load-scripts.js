/**
 * 测试辅助：把游戏现有的浏览器全局脚本加载进 jsdom 环境
 */
import fs from 'node:fs';
import path from 'node:path';

export function loadScripts(files) {
  for (const file of files) {
    const absolutePath = path.resolve(process.cwd(), file);
    const code = fs.readFileSync(absolutePath, 'utf8');
    window.eval(code);
  }
}

export function loadJSON(relativePath) {
  const absolutePath = path.resolve(process.cwd(), relativePath);
  return JSON.parse(fs.readFileSync(absolutePath, 'utf8'));
}
