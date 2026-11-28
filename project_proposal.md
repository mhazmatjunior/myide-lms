# Project Proposal: My IDE Technical Learning Platform

This proposal outlines a secure, custom learning platform for **My IDE, a technical learning platform with three departments: Artificial Intelligence, Cyber Security and Software Development**. It will host courses and monitor learner engagement using a modern tech stack that operates entirely on **free-tier cloud infrastructure**.

---

## 1. Project Overview & Concept
Most standard LMS platforms are expensive (charging high monthly fees per user) and difficult to customize. My IDE focuses on technical courses and a dynamic learner experience.

We will build a lightweight, custom web application tailored to Artificial Intelligence, Cyber Security and Software Development. It will allow us to securely host video courses, manage member accounts under a strict permissions model, and track user progress and active learning time down to the second.

---

## 2. Core Features & User Roles

To maintain organizational control, the platform will support three distinct account levels:

*   **Super Admin:** Has absolute control over the platform. Can create courses, upload lessons, review company-wide user analytics, and **assign administrative permissions** (promote/demote accounts) to other team members.
*   **Admin:** The content creators. Admins can upload courses, organize materials into chapters/modules, write descriptions, embed video lessons, and monitor employee completion rates and viewing times.
*   **Users (Employees/Students):** The learners. They log in securely, view their assigned courses, play video lessons, complete quizzes, and track their personal learning progress.

---

## 3. Detailed User Experience & System Flow

### Course Setup (Admin Experience)
Admins upload technical courses by breaking them down into Modules (Chapters) and Lessons. Instead of paying for expensive video hosting servers, videos are hosted as **Unlisted on YouTube** or stored on **Google Drive** and embedded securely.

Our system strips away standard YouTube recommendations and player controls to give a clean, branded video experience.

### Learning & Tracking (Employee Experience)
When a learner signs in, they enter their dashboard showing assigned courses and their current progress percentage.
Inside a course:
1. They watch video lessons through a clean, distraction-free player.
2. While the video is playing, the system actively tracks their time.
3. If they switch tabs to check an email or minimize the browser, the time tracking **immediately pauses** to ensure data accuracy.
4. Once they watch the course and mark it as complete, their status is updated, and they can progress to the next lesson.

### Analytics Dashboard (Management Experience)
Admins and Super Admins have access to a reporting portal. This dashboard displays:
*   Which employees have logged in recently.
*   The exact percentage of courses each employee has completed.
*   **Total active learning time** (e.g., *“User X spent 3 hours and 14 minutes actively watching lessons”*).

---

## 4. The Free-Tier Technology Stack

We will build this system using industry-leading cloud tools that offer generous free tiers. This allows us to run the application for **$0/month** during our growth phase:

*   **User Interface (Frontend):** **Next.js & React**. This provides an ultra-fast, mobile-friendly interface with high-end dark aesthetics for technical education.
*   **Hosting:** **Vercel** or **Netlify** (Free hosting with automatic deployment).
*   **Database & User Security:** **Supabase** (Provides secure user logins, encrypted databases, and runs role verification rules).
*   **Video Delivery:** **YouTube (Unlisted)** or **Google Drive Video embeds** (Offers infinite free storage and fast streaming speeds).
*   **Course Player:** **Plyr.js** (A custom player layer that wraps the video to hide third-party branding and player ads).

---

## 5. Security & Intellectual Property Protection
Although we use free tools, our course materials are protected:
1. **Unlisted Content:** Videos hosted on YouTube are set to "Unlisted," preventing search engines and the general public from finding them.
2. **Access Control:** The database uses Row Level Security (RLS). A user account can only read information. If a hacker tries to modify courses or view admin statistics, Supabase automatically blocks the request at the database level.
3. **Tab-Aware Tracking:** Time tracking counts actual focus time, preventing users from opening a course, leaving the computer, and earning "fake" credit.

---

## 6. Business Value & Cost Savings
*   **Zero License Costs:** No per-user monthly charges (unlike platforms like Teachable, Thinkific, or Moodle hosting services).
*   **Complete Customization:** We own the layout. We can add custom media playback options, quizzes, or company branding adjustments instantly.
*   **Accountability:** Managers receive accurate, real-time logs proving whether employees are actually training.
