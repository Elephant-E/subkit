/* 前端脚本：按功能拆成片段，导出时拼接成一个文件（浏览器一次加载 /app.js）。 */
import { PART as CORE } from './script/core.ts';
import { PART as VIEWS } from './script/views.ts';
import { PART as SETTINGS } from './script/settings.ts';
import { PART as TEMPLATES } from './script/templates.ts';
import { PART as EDITOR } from './script/editor.ts';
import { PART as NODES } from './script/nodes.ts';

export const UI_SCRIPT = [CORE, VIEWS, SETTINGS, TEMPLATES, EDITOR, NODES].join('');
