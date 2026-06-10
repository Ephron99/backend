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
  // POST: Create a new exam with multiple-choice questions
app.post('/api/exams', async (req, res) => {
  const { title, date, questions } = req.body;

  // We grab a specific connection from the pool so we can do a Transaction
  const connection = await pool.getConnection();

  try {
    // 1. Start the transaction
    await connection.beginTransaction();

    // 2. Insert the main exam record
    const [examResult] = await connection.execute(
      'INSERT INTO exams (title, exam_date) VALUES (?, ?)',
      [title, date]
    );
    const examId = examResult.insertId; // The ID of the newly created exam

    // 3. Loop through and insert all questions linked to this examId
    for (let q of questions) {
      // Convert the JavaScript array of options into a JSON string for MySQL
      const optionsJson = JSON.stringify(q.options); 
      
      await connection.execute(
        'INSERT INTO questions (exam_id, question_text, options, correct_answer_index) VALUES (?, ?, ?, ?)',
        [examId, q.questionText, optionsJson, q.correctAnswerIndex]
      );
    }

    // 4. Commit the transaction (save it permanently)
    await connection.commit();
    res.status(201).json({ message: "Exam and questions saved successfully!", examId });

  } catch (error) {
    // If anything fails, undo all changes!
    await connection.rollback();
    console.error("Transaction Error:", error);
    res.status(500).json({ error: "Failed to save exam." });
  } finally {
    // Always release the connection back to the pool
    connection.release();
  }
});

// GET: Fetch all exams to display in the table
app.get('/api/exams', async (req, res) => {
  try {
    // We order by created_at DESC to show newest exams first
    const [exams] = await pool.execute('SELECT * FROM exams ORDER BY created_at DESC');
    res.status(200).json(exams);
  } catch (error) {
    console.error("Fetch Exams Error:", error);
    res.status(500).json({ error: "Failed to fetch exams from database." });
  }
});

// DELETE: Remove an exam (and its questions automatically via ON DELETE CASCADE)
app.delete('/api/exams/:id', async (req, res) => {
  try {
    const examId = req.params.id;
    await pool.execute('DELETE FROM exams WHERE id = ?', [examId]);
    res.status(200).json({ message: "Exam deleted successfully." });
  } catch (error) {
    console.error("Delete Exam Error:", error);
    res.status(500).json({ error: "Failed to delete exam." });
  }
});

// PUT: Update just the exam title and date
app.put('/api/exams/:id', async (req, res) => {
  try {
    const examId = req.params.id;
    const { title, date } = req.body;
    await pool.execute(
      'UPDATE exams SET title = ?, exam_date = ? WHERE id = ?',
      [title, date, examId]
    );
    res.status(200).json({ message: "Exam updated successfully." });
  } catch (error) {
    console.error("Update Exam Error:", error);
    res.status(500).json({ error: "Failed to update exam." });
  }
});

// GET: Fetch all questions for a specific exam
app.get('/api/exams/:id/questions', async (req, res) => {
  try {
    const [questions] = await pool.execute(
      'SELECT * FROM questions WHERE exam_id = ?', 
      [req.params.id]
    );
    res.status(200).json(questions);
  } catch (error) {
    console.error("Fetch Questions Error:", error);
    res.status(500).json({ error: "Failed to fetch questions." });
  }
});

// POST: Add a new question to an EXISTING exam
app.post('/api/exams/:id/questions', async (req, res) => {
  try {
    const examId = req.params.id;
    const { questionText, options, correctAnswerIndex } = req.body;
    
    const [result] = await pool.execute(
      'INSERT INTO questions (exam_id, question_text, options, correct_answer_index) VALUES (?, ?, ?, ?)',
      [examId, questionText, JSON.stringify(options), correctAnswerIndex]
    );
    res.status(201).json({ message: "Question added successfully!", id: result.insertId });
  } catch (error) {
    console.error("Add Question Error:", error);
    res.status(500).json({ error: "Failed to add question." });
  }
});

// PUT: Update an existing question
app.put('/api/questions/:id', async (req, res) => {
  try {
    const questionId = req.params.id;
    const { questionText, options, correctAnswerIndex } = req.body;
    
    await pool.execute(
      'UPDATE questions SET question_text = ?, options = ?, correct_answer_index = ? WHERE id = ?',
      [questionText, JSON.stringify(options), correctAnswerIndex, questionId]
    );
    res.status(200).json({ message: "Question updated successfully!" });
  } catch (error) {
    console.error("Update Question Error:", error);
    res.status(500).json({ error: "Failed to update question." });
  }
});

// DELETE: Remove a specific question
app.delete('/api/questions/:id', async (req, res) => {
  try {
    const questionId = req.params.id;
    await pool.execute('DELETE FROM questions WHERE id = ?', [questionId]);
    res.status(200).json({ message: "Question deleted successfully!" });
  } catch (error) {
    console.error("Delete Question Error:", error);
    res.status(500).json({ error: "Failed to delete question." });
  }
});

// let visitors = [
//   { id: 1, names: "Francois Audace", documentId: "1199680000000123", department: "Banks and Deposit" }
// ];

// app.get('/api/visitors', (req, res) => {
//   // We use .json() instead of the messy JSON.stringify() from yesterday!
//   res.status(200).json(visitors); 
// });


// app.post('/api/visitors', (req, res) => {
//   const newVisitor = req.body; // This grabs the data sent from Postman/React

//   // Basic validation: Don't save if they forgot the name
//   if (!newVisitor.names || !newVisitor.documentId) {
//     return res.status(400).json({ error: "Names and Document ID are required" });
//   }

 
//   const recordToSave = {
//     id: Date.now(),
//     ...newVisitor,
//     timestamp: new Date().toISOString()
//   };

//   // Save it to our array
//   visitors.push(recordToSave);

//   // Send a success response back to the client
//   res.status(201).json({ 
//     message: "Visitor successfully logged!", 
//     data: recordToSave 
//   });
// });
// app.put('/api/visitors/:id', (req, res) => {
    
//     const visitorId = parseInt(req.params.id); 
//     const updatedData = req.body;
//     const visitorIndex = visitors.findIndex(v => v.id === visitorId);
  
//     if (visitorIndex === -1) {
//       return res.status(404).json({ error: `Visitor with ID ${visitorId} not found.` });
//     }
//     visitors[visitorIndex] = {
//       ...visitors[visitorIndex], // Keep the existing ID and timestamp
//       ...updatedData             // Overwrite with the new names, department, etc.
//     };
  
//     res.status(200).json({
//       message: "Visitor successfully updated!",
//       data: visitors[visitorIndex]
//     });
//   });
 
// app.delete('/api/visitors/:id', (req, res) => {
//     const visitorId = parseInt(req.params.id);
    
//     const visitorIndex = visitors.findIndex(v => v.id === visitorId);
  
//     if (visitorIndex === -1) {
//       return res.status(404).json({ error: `Visitor with ID ${visitorId} not found.` });
//     }
  
//     visitors.splice(visitorIndex, 1);
  
//     // Send back a success message 
//     res.status(200).json({ message: `Visitor ${visitorId} successfully deleted.` });
//   });
// ---------------------------------------------------------

app.listen(PORT, () => {
  console.log(`Express API running on http://localhost:${PORT}`);
});