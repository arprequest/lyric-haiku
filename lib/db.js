/** Run a query, creating its table first if this database doesn't have it yet. */
export async function withTable(env, createTable, query) {
  try {
    return await query()
  } catch (error) {
    if (!error.message?.includes('no such table')) throw error
    await env.DB.prepare(createTable).run()
    return query()
  }
}
