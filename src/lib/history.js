export async function logHistory(client, { entityType, entityId, action, fromStatus, toStatus, comment, userId }) {
  await client.query(
    `INSERT INTO workflow_history(entity_type, entity_id, action, from_status, to_status, comment, user_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [entityType, entityId, action, fromStatus ?? null, toStatus ?? null, comment ?? null, userId ?? null]
  );
}

export async function getHistory(db, entityType, entityId) {
  const { rows } = await db.query(
    `SELECT h.*, u.username, u.full_name FROM workflow_history h
       LEFT JOIN app_user u ON u.id = h.user_id
      WHERE entity_type = $1 AND entity_id = $2 ORDER BY h.created_at DESC, h.id DESC`,
    [entityType, entityId]
  );
  return rows;
}
