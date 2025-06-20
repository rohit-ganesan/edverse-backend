# Firebase Cloud Functions Documentation

This document provides comprehensive documentation for all Firebase Cloud Functions in the EdVerse backend.

## 🏗️ Architecture Overview

The backend uses Firebase Cloud Functions to provide serverless API endpoints and database triggers. All functions are written in TypeScript with strict type checking.

### Function Organization

```
functions/src/
├── auth/              # Authentication-related functions
├── courses/           # Course management functions  
├── dashboard/         # Dashboard data functions
├── instructors/       # Instructor management functions
├── students/          # Student management functions
├── notifications/     # Notification functions
└── lib/              # Shared utilities and types
```

## 🔐 Authentication Functions

### `onUserCreate`
**Trigger**: Firestore document created in `users/{userId}`
**Type**: Database trigger
**Purpose**: Processes new user registrations

```typescript
/**
 * Trigger when a new user is created in the users collection
 * Creates role-specific documents and sets custom claims
 *
 * @trigger firestore document created in users/{userId}
 */
```

**Flow**:
1. Triggered when user profile is created in Firestore
2. Sets custom claims based on user role
3. Creates role-specific document (Student/Instructor)
4. Logs success/failure for monitoring

**Input**: User profile data from Firestore trigger
**Output**: Role-specific documents created, custom claims set
**Permissions**: Automatic trigger, no auth required

### `updateUserProfile`
**Type**: HTTPS callable function
**Purpose**: Updates user profile information

```typescript
/**
 * Updates user profile information in Firestore
 * Validates input and updates both auth and firestore records
 *
 * @param data - Profile update data
 * @param context - Firebase auth context
 */
```

**Input**:
```typescript
{
  firstName?: string;
  lastName?: string;
  displayName?: string;
  // Other profile fields
}
```

**Output**: Updated user profile
**Permissions**: Authenticated users can update their own profile

## 📚 Course Management Functions

### `createCourse`
**Type**: HTTPS callable function
**Purpose**: Creates a new course

**Input**:
```typescript
{
  title: string;
  description: string;
  subject: string;
  grade?: string;
  instructorId: string;
}
```

**Output**: Created course object with ID
**Permissions**: Instructors and Administrators only

### `getUserCourses`
**Type**: HTTPS callable function
**Purpose**: Retrieves courses for a user based on their role

**Input**: None (uses auth context)
**Output**: Array of course objects
**Permissions**: Authenticated users

## 📊 Dashboard Functions

### `getDashboardStats`
**Type**: HTTPS callable function
**Purpose**: Retrieves dashboard statistics for different user roles

**Input**: None (uses auth context)
**Output**:
```typescript
{
  totalStudents?: number;
  totalInstructors?: number;
  totalCourses?: number;
  enrolledCourses?: number;
  // Role-specific stats
}
```

**Permissions**: All authenticated users (data filtered by role)

## 👥 User Management Functions

### `getStudents`
**Type**: HTTPS callable function
**Purpose**: Retrieves list of students

**Input**: Optional pagination parameters
**Output**: Array of student profiles
**Permissions**: Instructors and Administrators

### `getInstructors`
**Type**: HTTPS callable function
**Purpose**: Retrieves list of instructors

**Input**: Optional pagination parameters
**Output**: Array of instructor profiles
**Permissions**: Administrators only

### `enrollStudentInCourse`
**Type**: HTTPS callable function
**Purpose**: Enrolls a student in a course

**Input**:
```typescript
{
  studentId: string;
  courseId: string;
}
```

**Output**: Updated enrollment status
**Permissions**: Instructors (for their courses) and Administrators

## 🔔 Notification Functions

### `createNotification`
**Type**: HTTPS callable function
**Purpose**: Creates system notifications

**Input**:
```typescript
{
  title: string;
  message: string;
  targetRole?: 'Student' | 'Instructor' | 'Administrator';
  targetUsers?: string[];
  priority: 'low' | 'medium' | 'high';
}
```

**Output**: Created notification object
**Permissions**: Administrators only

### `getUserNotifications`
**Type**: HTTPS callable function
**Purpose**: Retrieves notifications for the current user

**Input**: Optional limit and pagination parameters
**Output**: Array of notification objects
**Permissions**: Authenticated users (filtered by role/targeting)

## 🗄️ Firestore Schema

### Collections Overview

#### `users/{uid}`
```typescript
interface UserProfile {
  firstName: string;
  lastName: string;
  email: string;
  role: 'Student' | 'Instructor' | 'Administrator';
  displayName: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `students/{uid}`
```typescript
interface Student {
  firstName: string;
  lastName: string;
  email: string;
  grade: string;
  enrolledCourses: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `instructors/{uid}`
```typescript
interface Instructor {
  firstName: string;
  lastName: string;
  email: string;
  subjects: string[];
  courses: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `courses/{courseId}`
```typescript
interface Course {
  title: string;
  description: string;
  subject: string;
  grade?: string;
  instructorId: string;
  enrolledStudents: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

#### `notifications/{notificationId}`
```typescript
interface Notification {
  title: string;
  message: string;
  targetRole?: 'Student' | 'Instructor' | 'Administrator';
  targetUsers?: string[];
  priority: 'low' | 'medium' | 'high';
  isActive: boolean;
  createdAt: Timestamp;
  expiresAt?: Timestamp;
}
```

## 🔒 Security & Permissions

### Custom Claims
Functions use Firebase Auth custom claims for role-based access:

```typescript
// Set during user creation
{
  role: 'Student' | 'Instructor' | 'Administrator'
}
```

### Function-Level Security
All HTTPS callable functions validate authentication:

```typescript
if (!context.auth) {
  throw new functions.https.HttpsError('unauthenticated', 'Must be signed in');
}
```

### Role-Based Access
Functions check user roles before performing operations:

```typescript
const userRole = context.auth.token.role;
if (userRole !== 'Administrator') {
  throw new functions.https.HttpsError('permission-denied', 'Admin access required');
}
```

## 🧪 Testing & Development

### Firebase Emulator Setup

```bash
# Start all emulators
firebase emulators:start

# Start specific emulators
firebase emulators:start --only functions,firestore,auth

# Import test data
firebase emulators:start --import=./test-data
```

### Emulator Endpoints
- **Functions**: http://localhost:5001/your-project/us-central1
- **Firestore**: http://localhost:8080
- **Auth**: http://localhost:9099
- **Emulator UI**: http://localhost:4000

### Testing Functions

```bash
# Run function tests
cd functions
npm test

# Run specific test
npm test -- --grep "onUserCreate"

# Run with coverage
npm test -- --coverage
```

### Manual Testing
Use the Firebase Emulator UI or call functions directly:

```javascript
// Example: Test getUserNotifications
const functions = firebase.functions();
const getUserNotifications = functions.httpsCallable('getUserNotifications');

getUserNotifications({ limit: 10 })
  .then(result => console.log(result.data))
  .catch(error => console.error(error));
```

## 🚀 Deployment

### Development Deployment
```bash
# Deploy all functions
firebase deploy --only functions --project dev

# Deploy specific function
firebase deploy --only functions:onUserCreate --project dev
```

### Production Deployment
```bash
# Deploy to production
firebase deploy --only functions --project production

# Deploy with confirmation
firebase deploy --only functions --project production --force
```

### Environment Configuration
Set environment variables for functions:

```bash
# Set configuration
firebase functions:config:set someservice.key="THE API KEY"

# Get current config
firebase functions:config:get

# Deploy config changes
firebase deploy --only functions
```

## 📊 Monitoring & Logging

### Function Logs
View logs in Firebase Console or via CLI:

```bash
# View recent logs
firebase functions:log

# View logs for specific function
firebase functions:log --only getUserNotifications

# Tail logs in real-time
firebase functions:log --follow
```

### Error Handling
All functions use centralized error handling:

```typescript
import { handleError } from '../lib/errors';

try {
  // Function logic
} catch (error) {
  handleError(error, 'functionName', 'Description of what failed');
  throw new functions.https.HttpsError('internal', 'Operation failed');
}
```

### Performance Monitoring
- Function execution times tracked automatically
- Memory usage monitored
- Error rates and success rates available in Firebase Console

## 🔄 Migration Functions

### `runTeacherToInstructorMigration`
**Type**: HTTPS callable function (Admin only)
**Purpose**: Migrates legacy teacher data to instructor format

**Usage**: One-time migration function for data structure updates
**Permissions**: Administrators only
**Note**: Should be removed after successful migration

## 📚 Development Guidelines

### Adding New Functions

1. **Create function file** in appropriate domain folder
2. **Add TSDoc comment** describing purpose and usage
3. **Implement proper error handling** with `handleError`
4. **Add authentication checks** for callable functions
5. **Write unit tests** for the function
6. **Update this documentation** with function details
7. **Export function** in `src/index.ts`

### Code Style
- Use TypeScript strict mode
- Prefer interfaces over any types
- Use proper error handling patterns
- Follow naming conventions (verb-oriented)
- Add comprehensive logging

### Testing Requirements
- Unit tests for all business logic
- Integration tests with emulator
- Error scenario testing
- Performance testing for data-heavy functions

## 🆘 Troubleshooting

### Common Issues

1. **Function timeout**: Increase timeout in function configuration
2. **Memory errors**: Increase memory allocation
3. **Permission errors**: Check custom claims and auth context
4. **Firestore errors**: Verify security rules and indexes

### Debug Mode
Enable debug logging in development:

```typescript
import * as logger from 'firebase-functions/logger';

logger.debug('Debug information', { data: someData });
```

### Performance Optimization
- Use Firestore batch operations for multiple writes
- Implement proper pagination for large datasets
- Cache frequently accessed data
- Use Cloud Firestore indexes for complex queries

For additional support, refer to the [Firebase Functions documentation](https://firebase.google.com/docs/functions) or the project's issue tracker. 