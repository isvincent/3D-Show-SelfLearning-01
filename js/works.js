// 解析檔名：114年度-(編號)-(班級+座號)-姓名[-主題]
import { RAW_WORKS } from './data.js';

const CN = ['零', '一', '二', '三', '四', '五', '六'];

export function parseWork(raw, index) {
  const base = raw.file.replace(/\.[^.]+$/, '').replace(/_page-\d+/g, '');
  const parts = base.split('-');
  const year = parts[0] || '';
  const no = parts[1] || String(index + 1).padStart(2, '0');
  const code = parts[2] || '';
  const name = (parts[3] || '').trim();
  const topic = parts.slice(4).join('-').trim();

  let cls = code, seat = '';
  if (/^\d{5}$/.test(code)) { cls = code.slice(0, 3); seat = code.slice(3); }
  else if (/^\d{4}$/.test(code)) { cls = code.slice(0, 2); seat = code.slice(2); }

  let clsLabel = cls;
  let grade = '其他';
  if (/^\d{3}$/.test(cls)) {
    const g = +cls[0];
    clsLabel = `${cls}班（${CN[g] || g}年${+cls.slice(1)}班）`;
    grade = g === 1 ? '高一' : g === 2 ? '高二' : g === 3 ? '高三' : '其他';
  } else if (/[一二三]/.test(cls)) {
    const m = cls.match(/[一二三]/)[0];
    grade = '高' + m;
    clsLabel = cls + '班';
  }

  return {
    index,
    key: raw.key,
    file: raw.file,
    src: 'images/' + encodeURIComponent(raw.file),
    thumb: `assets/thumbs/${raw.key}.jpg`,
    mid: `assets/mid/${raw.key}.jpg`,
    aspect: raw.w / raw.h,
    year: year ? `${year}年度` : '',
    no,
    cls,
    clsShort: /^\d{3}$/.test(cls) ? cls + '班' : cls + (cls.endsWith('班') ? '' : '班'),
    clsLabel,
    seat: seat ? seat : '—',
    seatLabel: seat ? `${seat} 號` : '—',
    grade,
    name,
    topic,
    search: `${no} ${code} ${cls} ${name} ${topic}`.toLowerCase(),
  };
}

export const WORKS = RAW_WORKS.map(parseWork);
