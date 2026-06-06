const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const pool = require('./db');
const app = express();

const PORT = 3000;
app.use(cors());
app.use(express.json());

// Create a Custom Access Logger
app.use((req, res, next) => {
    const timestamp = new Date().toISOString();
    // req.method is GET/POST, req.url is /api/visitors
    console.log(`[${timestamp}] ${req.method} request made to ${req.url}`);
    
    // CRITICAL: You must call next() or the request gets stuck here forever!
    next(); 
  });


  // REGISTER ROUTE
app.post('/api/auth/register', async (req, res) => {
    try {
      const { firstName, lastName, email, password } = req.body;
  
      // Check if email exists
      const [existingUsers] = await pool.execute(
        'SELECT * FROM users WHERE email = ?', 
        [email]
      );
  
      if (existingUsers.length > 0) {
        return res.status(400).json({ error: "Email already in use." });
      }
  
      // Scramble the password
      const hashedPassword = await bcrypt.hash(password, 10);
  
      // Insert new user into the SQL table
      await pool.execute(
        'INSERT INTO users (first_name, last_name, email, password) VALUES (?, ?, ?, ?)',
        [firstName, lastName, email, hashedPassword]
      );
  
      res.status(201).json({ message: "Account created successfully!" });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error during registration." });
    }
  });
  
  // LOGIN ROUTE
  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body;
  
      // Find the user by email
      const [users] = await pool.execute(
        'SELECT * FROM users WHERE email = ?', 
        [email]
      );
  
      // If the array is empty, the user doesn't exist
      if (users.length === 0) {
        return res.status(404).json({ error: "User not found." });
      }
  
      const user = users[0]; // Grab the first user from the results array
  
      // Compare the passwords
      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        return res.status(401).json({ error: "Invalid credentials." });
      }
  
      res.status(200).json({ 
        message: `Welcome back, ${user.first_name}!`,
        user: { id: user.id, firstName: user.first_name, email: user.email } 
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error during login." });
    }
  });

let visitors = [
  { id: 1, names: "Francois Audace", documentId: "1199680000000123", department: "Banks and Deposit" }
];

app.get('/api/visitors', (req, res) => {
  // We use .json() instead of the messy JSON.stringify() from yesterday!
  res.status(200).json(visitors); 
});


app.post('/api/visitors', (req, res) => {
  const newVisitor = req.body; // This grabs the data sent from Postman/React

  // Basic validation: Don't save if they forgot the name
  if (!newVisitor.names || !newVisitor.documentId) {
    return res.status(400).json({ error: "Names and Document ID are required" });
  }

 
  const recordToSave = {
    id: Date.now(),
    ...newVisitor,
    timestamp: new Date().toISOString()
  };

  // Save it to our array
  visitors.push(recordToSave);

  // Send a success response back to the client
  res.status(201).json({ 
    message: "Visitor successfully logged!", 
    data: recordToSave 
  });
});
app.put('/api/visitors/:id', (req, res) => {
    
    const visitorId = parseInt(req.params.id); 
    const updatedData = req.body;
    const visitorIndex = visitors.findIndex(v => v.id === visitorId);
  
    if (visitorIndex === -1) {
      return res.status(404).json({ error: `Visitor with ID ${visitorId} not found.` });
    }
    visitors[visitorIndex] = {
      ...visitors[visitorIndex], // Keep the existing ID and timestamp
      ...updatedData             // Overwrite with the new names, department, etc.
    };
  
    res.status(200).json({
      message: "Visitor successfully updated!",
      data: visitors[visitorIndex]
    });
  });
 
app.delete('/api/visitors/:id', (req, res) => {
    const visitorId = parseInt(req.params.id);
    
    const visitorIndex = visitors.findIndex(v => v.id === visitorId);
  
    if (visitorIndex === -1) {
      return res.status(404).json({ error: `Visitor with ID ${visitorId} not found.` });
    }
  
    visitors.splice(visitorIndex, 1);
  
    // Send back a success message 
    res.status(200).json({ message: `Visitor ${visitorId} successfully deleted.` });
  });
// ---------------------------------------------------------

app.listen(PORT, () => {
  console.log(`Express API running on http://localhost:${PORT}`);
});