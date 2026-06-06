const mysql = require('mysql2/promise'); // Note the '/promise' to allow async/await

// Create the connection pool
const pool = mysql.createPool({
  host: 'localhost',       // Or your remote database IP
  user: 'root',            // Your MySQL username
  password: '', // Your MySQL password (change this!)
  database: 'evs_database',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

// Test the connection
pool.getConnection()
  .then(connection => {
    console.log(' Connected to MySQL Database');
    connection.release();
  })
  .catch(err => console.error(' MySQL Connection Error:', err.message));

module.exports = pool;