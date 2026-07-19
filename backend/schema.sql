-- MySQL Schema for Smart Timetable & Notification Management System with Telegram Chatbot

-- Create Database if not exists (checked in Node.js config, but included here for reference)
-- CREATE DATABASE IF NOT EXISTS smart_timetable;
-- USE smart_timetable;

-- 1. Students Table
CREATE TABLE IF NOT EXISTS students (
  student_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  roll_number VARCHAR(50) UNIQUE,
  password VARCHAR(255) NOT NULL,
  branch VARCHAR(50),
  year VARCHAR(50),
  section VARCHAR(50),
  role VARCHAR(50) NOT NULL DEFAULT 'student' -- 'student', 'class_leader', 'admin'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. Timetable Table
CREATE TABLE IF NOT EXISTS timetable (
  id INT AUTO_INCREMENT PRIMARY KEY,
  branch VARCHAR(50) NOT NULL,
  year VARCHAR(50) NOT NULL,
  section VARCHAR(50) NOT NULL,
  day VARCHAR(20) NOT NULL,          -- 'Monday', 'Tuesday', etc.
  subject VARCHAR(255) NOT NULL,
  start_time VARCHAR(10) NOT NULL,   -- '09:00' (24h format)
  end_time VARCHAR(10) NOT NULL,     -- '10:00'
  faculty VARCHAR(255) NOT NULL,
  UNIQUE KEY unique_slot (branch, year, section, day, start_time, subject)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. Announcements Table
CREATE TABLE IF NOT EXISTS announcements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  branch VARCHAR(50),                -- 'ALL' or specific
  year VARCHAR(50),                  -- 'ALL' or specific
  section VARCHAR(50),               -- 'ALL' or specific
  created_by VARCHAR(255) NOT NULL,   -- Name or Email of poster
  due_date DATE DEFAULT NULL,        -- Optional due date reminder
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. Leader Requests Table
CREATE TABLE IF NOT EXISTS leader_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'Pending', -- 'Pending', 'Approved', 'Rejected'
  FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 5. Notifications Log Table
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type VARCHAR(50) NOT NULL,         -- 'morning', 'night', 'before_class', 'announcement', 'emergency'
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  branch VARCHAR(50),                -- 'ALL' or specific
  year VARCHAR(50),                  -- 'ALL' or specific
  section VARCHAR(50),               -- 'ALL' or specific
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 6. Trigger History Table
CREATE TABLE IF NOT EXISTS trigger_history (
  trigger_key VARCHAR(255) PRIMARY KEY,
  triggered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 7. Study Materials Table
CREATE TABLE IF NOT EXISTS materials (
  id INT AUTO_INCREMENT PRIMARY KEY,
  subject VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL,
  file_path VARCHAR(255) NOT NULL,     -- Path where the uploaded PDF file is saved
  file_name VARCHAR(255) NOT NULL,     -- User-facing display name of PDF
  branch VARCHAR(50) NOT NULL,
  year VARCHAR(50) NOT NULL,
  section VARCHAR(50) NOT NULL,
  uploaded_by VARCHAR(255) NOT NULL,   -- Name and role of CR/Admin
  due_date DATE DEFAULT NULL,        -- Optional submission deadline
  uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 8. Timetable Images Table
CREATE TABLE IF NOT EXISTS timetable_images (
  branch VARCHAR(50) NOT NULL,
  year VARCHAR(50) NOT NULL,
  section VARCHAR(50) NOT NULL,
  image_path VARCHAR(255) NOT NULL,
  uploaded_by VARCHAR(255) NOT NULL,
  uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (branch, year, section)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 9. Telegram Users Table
CREATE TABLE IF NOT EXISTS telegram_users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  telegram_chat_id VARCHAR(50) UNIQUE NOT NULL,
  telegram_username VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 10. Assignments Table
CREATE TABLE IF NOT EXISTS assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  subject VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL,
  due_date DATE NOT NULL,
  branch VARCHAR(50) NOT NULL,
  year VARCHAR(50) NOT NULL,
  section VARCHAR(50) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 11. Attendance Table
CREATE TABLE IF NOT EXISTS attendance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  subject VARCHAR(255) NOT NULL,
  percentage DECIMAL(5,2) NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY student_subject (student_id, subject),
  FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 12. Exams Table
CREATE TABLE IF NOT EXISTS exams (
  id INT AUTO_INCREMENT PRIMARY KEY,
  subject VARCHAR(255) NOT NULL,
  exam_date DATE NOT NULL,
  time VARCHAR(10) NOT NULL,         -- '09:30' (24h format)
  room VARCHAR(50) NOT NULL,
  branch VARCHAR(50) NOT NULL,
  year VARCHAR(50) NOT NULL,
  section VARCHAR(50) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 13. Telegram Subscribers Table
CREATE TABLE IF NOT EXISTS telegram_subscribers (
  telegram_chat_id VARCHAR(50) PRIMARY KEY,
  roll_number VARCHAR(100) NOT NULL,
  student_name VARCHAR(255) NOT NULL,
  branch VARCHAR(50),
  year VARCHAR(50),
  section VARCHAR(50),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 14. Folders Table
CREATE TABLE IF NOT EXISTS folders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) UNIQUE NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

