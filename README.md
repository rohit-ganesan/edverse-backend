# EdVerse Backend

Firebase backend services for the EdVerse learning management system.

## 🏗️ Architecture

This backend provides:
- **Authentication**: Firebase Auth for user management
- **Database**: Cloud Firestore for data storage
- **Functions**: Cloud Functions for serverless API endpoints
- **Storage**: Firebase Storage for file uploads
- **Security**: Firestore security rules

## 📁 Project Structure

```
edverse-backend/
├── functions/                 # Cloud Functions
│   ├── src/
│   │   └── index.ts          # Main functions entry point
│   ├── package.json          # Functions dependencies
│   └── tsconfig.json         # TypeScript configuration
├── firestore.rules           # Firestore security rules
├── firestore.indexes.json    # Firestore indexes
├── firebase.json             # Firebase configuration
└── .firebaserc              # Firebase project configuration
```

## 🚀 Getting Started

### Prerequisites
- Node.js (v18 or higher)
- Firebase CLI (`npm install -g firebase-tools`)
- Firebase project setup

### Installation

1. Navigate to the backend directory:
   ```bash
   cd edverse-backend
   ```

2. Install dependencies:
   ```bash
   cd functions
   npm install
   ```

3. Start the Firebase emulators:
   ```bash
   firebase emulators:start
   ```

## 🔧 Available Scripts

### Development
```bash
# Start all emulators (Auth, Firestore, Functions, Storage)
firebase emulators:start

# Start specific emulators
firebase emulators:start --only functions,firestore

# Build functions
cd functions && npm run build

# Lint functions code
cd functions && npm run lint
```

### Deployment
```bash
# Deploy everything
firebase deploy

# Deploy only functions
firebase deploy --only functions

# Deploy only Firestore rules and indexes
firebase deploy --only firestore

# Deploy only storage rules
firebase deploy --only storage
```

## 🛠️ Firebase Services

### Authentication
- Email/password authentication
- Google OAuth integration
- Custom claims for role-based access
- User profile management

### Firestore Database
- User profiles and preferences
- Course and curriculum data
- Student and teacher records
- Attendance and grade tracking
- Real-time notifications

### Cloud Functions
- User profile creation triggers
- Data validation and processing
- Email notifications
- Scheduled tasks and cleanup
- API endpoints for complex operations

### Storage
- Profile pictures and avatars
- Course materials and documents
- Assignment submissions
- Media files for courses

## 📋 Security Rules

### Firestore Rules
Located in `firestore.rules`, these rules control:
- User data access permissions
- Role-based data visibility
- Data validation on writes
- Real-time listener security

### Storage Rules
Control file upload and access:
- User-specific file access
- File type validation
- Size limits
- Public vs private files

## 🧪 Testing

### Emulator Testing
```bash
# Start emulators with test data
firebase emulators:start --import=./test-data

# Export emulator data
firebase emulators:export ./test-data
```

### Unit Testing
```bash
cd functions
npm test
```

## 📊 Monitoring

### Firebase Console
- Function logs and metrics
- Firestore usage and performance
- Authentication statistics
- Storage usage

### Error Reporting
- Automatic error collection
- Performance monitoring
- Custom metrics tracking

## 🔐 Environment Variables

Create a `.env` file in the functions directory:
```env
# Add any environment-specific variables
SENDGRID_API_KEY=your_sendgrid_key
STRIPE_SECRET_KEY=your_stripe_key
```

## 📚 API Documentation

### Cloud Functions Endpoints

#### User Management
- `POST /api/users` - Create user profile
- `GET /api/users/{userId}` - Get user profile
- `PUT /api/users/{userId}` - Update user profile

#### Course Management
- `GET /api/courses` - List courses
- `POST /api/courses` - Create course
- `PUT /api/courses/{courseId}` - Update course

#### Student Management
- `GET /api/students` - List students
- `POST /api/students` - Add student
- `GET /api/students/{studentId}/grades` - Get student grades

## 🚀 Deployment

### Production Deployment
```bash
# Build and deploy to production
npm run build
firebase deploy --project production

# Deploy with specific target
firebase target:apply hosting frontend your-frontend-site
firebase deploy --only hosting:frontend
```

### Staging Deployment
```bash
# Deploy to staging environment
firebase deploy --project staging
```

## 🤝 Contributing

1. Follow TypeScript best practices
2. Write comprehensive tests
3. Update security rules as needed
4. Document new functions and APIs
5. Test with emulators before deployment

## 📄 License

This project is licensed under the MIT License.

---

**EdVerse Backend** - Powering education with Firebase 🔥 