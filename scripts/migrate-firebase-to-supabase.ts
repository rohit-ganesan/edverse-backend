#!/usr/bin/env ts-node

import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

// Load environment variables
dotenv.config();

// Firebase Admin SDK configuration
const firebaseConfig = {
  projectId: process.env.FIREBASE_PROJECT_ID,
  clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
};

// Supabase configuration
const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

// Initialize Firebase Admin SDK
if (!getApps().length) {
  initializeApp({
    credential: cert(firebaseConfig),
  });
}

const db = getFirestore();
const supabase = createClient(supabaseUrl, supabaseServiceKey);

interface MigrationConfig {
  collection: string;
  table: string;
  transform?: (doc: any) => any;
  validate?: (doc: any) => boolean;
}

const migrationConfigs: MigrationConfig[] = [
  {
    collection: 'users',
    table: 'user_profiles',
    transform: (doc) => ({
      id: doc.id,
      email: doc.email || '',
      first_name: doc.first_name || doc.firstName || '',
      last_name: doc.last_name || doc.lastName || '',
      address: doc.address || '',
      role: doc.role || 'Student',
      created_at: doc.created_at || doc.createdAt || new Date().toISOString(),
      updated_at: doc.updated_at || doc.updatedAt || new Date().toISOString(),
    }),
    validate: (doc) => !!doc.email,
  },
  {
    collection: 'courses',
    table: 'courses',
    transform: (doc) => ({
      id: doc.id,
      title: doc.title || '',
      description: doc.description || '',
      instructor_id: doc.instructor_id || doc.instructorId || null,
      credits: doc.credits || 0,
      duration: doc.duration || '',
      status: doc.status || 'active',
      created_at: doc.created_at || doc.createdAt || new Date().toISOString(),
      updated_at: doc.updated_at || doc.updatedAt || new Date().toISOString(),
    }),
    validate: (doc) => !!doc.title,
  },
  {
    collection: 'students',
    table: 'students',
    transform: (doc) => ({
      id: doc.id,
      user_id: doc.user_id || doc.userId || doc.id,
      student_id: doc.student_id || doc.studentId || '',
      enrollment_date: doc.enrollment_date || doc.enrollmentDate || new Date().toISOString(),
      graduation_date: doc.graduation_date || doc.graduationDate || null,
      major: doc.major || '',
      gpa: doc.gpa || 0.0,
      status: doc.status || 'active',
      created_at: doc.created_at || doc.createdAt || new Date().toISOString(),
      updated_at: doc.updated_at || doc.updatedAt || new Date().toISOString(),
    }),
    validate: (doc) => !!doc.user_id || !!doc.userId,
  },
  {
    collection: 'instructors',
    table: 'instructors',
    transform: (doc) => ({
      id: doc.id,
      user_id: doc.user_id || doc.userId || doc.id,
      department: doc.department || '',
      specialization: doc.specialization || '',
      hire_date: doc.hire_date || doc.hireDate || new Date().toISOString(),
      status: doc.status || 'active',
      created_at: doc.created_at || doc.createdAt || new Date().toISOString(),
      updated_at: doc.updated_at || doc.updatedAt || new Date().toISOString(),
    }),
    validate: (doc) => !!doc.user_id || !!doc.userId,
  },
  {
    collection: 'notifications',
    table: 'notifications',
    transform: (doc) => ({
      id: doc.id,
      title: doc.title || '',
      message: doc.message || '',
      type: doc.type || 'info',
      priority: doc.priority || 'normal',
      target_role: doc.target_role || doc.targetRole || null,
      target_user_id: doc.target_user_id || doc.targetUserId || null,
      read_by: doc.read_by || doc.readBy || [],
      created_at: doc.created_at || doc.createdAt || new Date().toISOString(),
      updated_at: doc.updated_at || doc.updatedAt || new Date().toISOString(),
    }),
    validate: (doc) => !!doc.title && !!doc.message,
  },
];

class DataMigrator {
  private migrationLog: any[] = [];
  private errorLog: any[] = [];

  async migrateCollection(config: MigrationConfig): Promise<void> {
    console.log(`\n🔄 Migrating ${config.collection} to ${config.table}...`);
    
    try {
      // Get all documents from Firebase collection
      const snapshot = await db.collection(config.collection).get();
      console.log(`📊 Found ${snapshot.size} documents in ${config.collection}`);
      
      let successCount = 0;
      let errorCount = 0;
      
      for (const doc of snapshot.docs) {
        try {
          const data = doc.data();
          
          // Validate document
          if (config.validate && !config.validate(data)) {
            console.warn(`⚠️  Skipping invalid document ${doc.id} in ${config.collection}`);
            this.errorLog.push({
              collection: config.collection,
              documentId: doc.id,
              error: 'Document validation failed',
              data,
            });
            errorCount++;
            continue;
          }
          
          // Transform data
          const transformedData = config.transform ? config.transform(data) : data;
          
          // Insert into Supabase
          const { error } = await supabase
            .from(config.table)
            .upsert(transformedData, { onConflict: 'id' });
          
          if (error) {
            throw new Error(error.message);
          }
          
          successCount++;
          console.log(`✅ Migrated ${doc.id}`);
          
        } catch (error: any) {
          console.error(`❌ Error migrating ${doc.id}:`, error.message);
          this.errorLog.push({
            collection: config.collection,
            documentId: doc.id,
            error: error.message,
            data: doc.data(),
          });
          errorCount++;
        }
      }
      
      console.log(`✅ Migration completed for ${config.collection}: ${successCount} success, ${errorCount} errors`);
      
      this.migrationLog.push({
        collection: config.collection,
        table: config.table,
        total: snapshot.size,
        success: successCount,
        errors: errorCount,
        timestamp: new Date().toISOString(),
      });
      
    } catch (error: any) {
      console.error(`❌ Failed to migrate ${config.collection}:`, error.message);
      this.errorLog.push({
        collection: config.collection,
        error: error.message,
      });
    }
  }

  async migrateAll(): Promise<void> {
    console.log('🚀 Starting Firebase to Supabase migration...');
    console.log('📅', new Date().toISOString());
    
    for (const config of migrationConfigs) {
      await this.migrateCollection(config);
    }
    
    this.saveLogs();
    this.printSummary();
  }

  private saveLogs(): void {
    const logsDir = path.join(__dirname, '../logs');
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    
    // Save migration log
    fs.writeFileSync(
      path.join(logsDir, `migration-${timestamp}.json`),
      JSON.stringify(this.migrationLog, null, 2)
    );
    
    // Save error log
    if (this.errorLog.length > 0) {
      fs.writeFileSync(
        path.join(logsDir, `errors-${timestamp}.json`),
        JSON.stringify(this.errorLog, null, 2)
      );
    }
  }

  private printSummary(): void {
    console.log('\n📊 Migration Summary:');
    console.log('====================');
    
    const totalSuccess = this.migrationLog.reduce((sum, log) => sum + log.success, 0);
    const totalErrors = this.migrationLog.reduce((sum, log) => sum + log.errors, 0);
    const totalDocuments = this.migrationLog.reduce((sum, log) => sum + log.total, 0);
    
    console.log(`Total documents processed: ${totalDocuments}`);
    console.log(`Successful migrations: ${totalSuccess}`);
    console.log(`Failed migrations: ${totalErrors}`);
    console.log(`Success rate: ${((totalSuccess / totalDocuments) * 100).toFixed(2)}%`);
    
    if (this.errorLog.length > 0) {
      console.log(`\n❌ Errors occurred. Check logs/errors-*.json for details.`);
    }
    
    console.log('\n✅ Migration completed!');
  }
}

// Run migration if this script is executed directly
if (require.main === module) {
  const migrator = new DataMigrator();
  migrator.migrateAll().catch(console.error);
}

export { DataMigrator, migrationConfigs };
