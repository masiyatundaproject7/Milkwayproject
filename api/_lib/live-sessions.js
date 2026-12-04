import { isMissingColumn } from './supa.js';

const normalize = row => row ? {
  ...row,
  scope: row.scope || 'public',
  ...(typeof row.is_live === 'boolean' ? {} : { is_live: String(row.status || '').toLowerCase() === 'live' }),
} : null;

async function readRows(ctx, { where, select, order = '', limit = 1, onlyLive = false }) {
  let fields = [...new Set(select.split(',').map(field => field.trim()).filter(Boolean))];
  let stateColumn = fields.includes('is_live') ? 'is_live' : '';
  for (let attempt = 0; attempt < 4; attempt++) {
    const currentFields = [...fields];
    if (stateColumn === 'status' && !currentFields.includes('status')) currentFields.push('status');
    const filters = [where, onlyLive && stateColumn ? `${stateColumn}=eq.${stateColumn === 'is_live' ? 'true' : 'live'}` : '']
      .filter(Boolean).join('&');
    const path = `mw_video_live_sessions?${filters ? `${filters}&` : ''}select=${currentFields.join(',')}${order ? `&order=${order}` : ''}&limit=${limit}`;
    try {
      const rows = await ctx.rest(path);
      return (Array.isArray(rows) ? rows : []).map(normalize);
    } catch (error) {
      if (stateColumn === 'is_live' && fields.includes('is_live') && isMissingColumn(error, 'is_live')) {
        fields = fields.filter(field => field !== 'is_live');
        stateColumn = 'status';
        continue;
      }
      if (stateColumn === 'status' && isMissingColumn(error, 'status')) throw error;
      if (fields.includes('scope') && isMissingColumn(error, 'scope')) {
        fields = fields.filter(field => field !== 'scope');
        continue;
      }
      if (fields.includes('host_name') && isMissingColumn(error, 'host_name')) {
        fields = fields.filter(field => field !== 'host_name');
        continue;
      }
      throw error;
    }
  }
  throw new Error('Live session query could not be completed.');
}

export async function readLiveSession(ctx, roomName, select = 'id,host_id,title,scope,is_live') {
  const [record] = await readRows(ctx, {
    where: `room_name=eq.${encodeURIComponent(roomName)}`,
    select,
  });
  return record || null;
}

export async function readLiveDirectory(ctx, { select, order = 'started_at.desc', limit = 60 } = {}) {
  return readRows(ctx, { where: '', select, order, limit, onlyLive: true });
}
