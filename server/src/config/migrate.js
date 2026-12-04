/*
 * sequelize.sync() creates missing tables but never adds new columns to old ones.
 * `sync({ alter: true })` does, but it also re-creates unique indexes on every start
 * in MySQL until it hits the 64-key limit. So instead: add any missing columns by hand.
 */
async function addMissingColumns(sequelize) {
  const qi = sequelize.getQueryInterface();
  const added = [];
  for (const model of Object.values(sequelize.models)) {
    const table = model.getTableName();
    let existing;
    try {
      existing = await qi.describeTable(table);
    } catch {
      continue; // table doesn't exist yet, sync() will create it
    }
    for (const [name, attr] of Object.entries(model.rawAttributes)) {
      const column = attr.field || name;
      if (existing[column] || attr.primaryKey) continue;
      const { unique, references, ...definition } = attr; // keep it simple: plain column, no constraints
      await qi.addColumn(table, column, { ...definition, allowNull: true });
      added.push(`${table}.${column}`);
    }
  }
  if (added.length) console.log("Added new columns:", added.join(", "));
}

module.exports = { addMissingColumns };
