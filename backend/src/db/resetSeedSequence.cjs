module.exports = async function resetSeedSequence(queryInterface, table) {
  const quotedTable = queryInterface.queryGenerator.quoteTable(table);
  await queryInterface.sequelize.query(
    `SELECT setval(
       pg_get_serial_sequence($table, 'id'),
       COALESCE((SELECT MAX(id) FROM ${quotedTable}), 0) + 1,
       false
     )`,
    { bind: { table } },
  );
};
