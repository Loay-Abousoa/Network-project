const express = require('express');
const app = express();
const PORT = 3000;

// When someone opens the main page, send them this text
app.get('/', (req, res) => {
  res.send('<h1>Hello from the laptop!</h1>');
});

// '0.0.0.0' = accept connections from other devices on the Wi-Fi
app.listen(PORT, '0.0.0.0', () => {
  console.log('Server running on port ' + PORT);
});
