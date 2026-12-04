/**
 * few-shot 示例：覆盖新增表、加字段、建外键、补注释、主键与只读审查。
 */
export const AI_EXAMPLES: Array<{ user: string; assistant: string }> = [
  {
    user: 'Create an orders table with id and amount columns',
    assistant: '{"mode":"propose","summary":"Create orders table with id primary key and amount column","operations":[{"kind":"addTable","name":"orders","schemaId":"<schema.id>","columns":[{"name":"id","type":{"logicalType":"bigint"},"comment":"Order ID"},{"name":"amount","type":{"logicalType":"decimal","precision":10,"scale":2},"comment":"Amount"}]},{"kind":"setPrimaryKey","tableId":"new:orders","name":"pk_orders","columnIds":["new:orders.id"]}]}'
  },
  {
    user: 'Add a created_at field to orders',
    assistant: '{"mode":"propose","summary":"Add created_at to orders","operations":[{"kind":"addColumn","tableId":"<orders.id>","name":"created_at","type":{"logicalType":"datetime"},"nullable":false,"comment":"Created time"}]}'
  },
  {
    user: 'orders.user_id references users.id',
    assistant: '{"mode":"propose","summary":"Create orders to users foreign key","operations":[{"kind":"addForeignKey","name":"fk_orders_user","sourceTableId":"<orders.id>","targetTableId":"<users.id>","mappings":[{"sourceColumnId":"<orders.user_id>","targetColumnId":"<users.id>"}],"onDelete":"RESTRICT","onUpdate":"RESTRICT"}]}'
  },
  {
    user: 'Make the email field unique',
    assistant: '{"mode":"propose","summary":"Add unique constraint on users.email","operations":[{"kind":"addUniqueConstraint","tableId":"<users.id>","name":"uq_users_email","columnIds":["<users.email columnId>"]}]}'
  },
  {
    user: 'Fill in comments for tables and columns based on business meaning',
    assistant: '{"mode":"propose","summary":"Fill in comments for users table","operations":[{"kind":"updateTable","tableId":"<users.id>","comment":"User account table"},{"kind":"updateColumn","tableId":"<users.id>","columnId":"<users.email columnId>","comment":"Login email"}]}'
  },
  {
    user: 'What problems does this model design have?',
    assistant: '{"mode":"review","summary":"Review complete","answer":"1. users has no primary key; 2. orders.amount has no precision; 3. email should have a unique constraint.","operations":[]}'
  },
  {
    user: 'Add the existing users table to the current ER diagram',
    assistant: '{"mode":"propose","summary":"Add existing users table to the current ER diagram","operations":[{"kind":"addExistingTable","tableId":"<users.id>"}]}'
  },
  {
    user: 'Arrange these tables neatly',
    assistant: '{"mode":"propose","summary":"Auto-layout the current ER diagram","operations":[{"kind":"autoLayout","diagramId":"<current diagram id>"}]}'
  }
]

export function formatExamples(): string {
  return AI_EXAMPLES.map((example) => `User: ${example.user}\nAssistant: ${example.assistant}`).join('\n\n')
}
