#!/usr/bin/env node

/**
 * Frontend Test Script for Simplified Finance Agent
 * Tests the simplified chat interface and tool tracking
 */

const http = require('http');

// Test configuration
const BACKEND_URL = 'http://localhost:8001';
const FRONTEND_URL = 'http://localhost:3000';

async function testBackendConnection() {
  console.log('🔧 Testing backend connection...');
  
  return new Promise((resolve) => {
    const req = http.get(`${BACKEND_URL}/health`, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode === 200) {
          console.log('✅ Backend is running and healthy');
          const health = JSON.parse(data);
          console.log(`   Status: ${health.status}`);
          console.log(`   Active sessions: ${health.active_sessions}`);
          resolve(true);
        } else {
          console.log(`❌ Backend health check failed: ${res.statusCode}`);
          resolve(false);
        }
      });
    });
    
    req.on('error', () => {
      console.log('❌ Backend is not running. Please start with: python start_simple.py');
      resolve(false);
    });
    
    req.setTimeout(5000, () => {
      console.log('⏰ Backend connection timeout');
      resolve(false);
    });
  });
}

async function testFrontendConnection() {
  console.log('🌐 Testing frontend connection...');
  
  return new Promise((resolve) => {
    const req = http.get(FRONTEND_URL, (res) => {
      if (res.statusCode === 200) {
        console.log('✅ Frontend is running');
        resolve(true);
      } else {
        console.log(`❌ Frontend responded with status: ${res.statusCode}`);
        resolve(false);
      }
    });
    
    req.on('error', () => {
      console.log('❌ Frontend is not running. Please start with: npm run dev');
      resolve(false);
    });
    
    req.setTimeout(5000, () => {
      console.log('⏰ Frontend connection timeout');
      resolve(false);
    });
  });
}

async function testChatAPI() {
  console.log('💬 Testing simplified chat API...');
  
  const testData = JSON.stringify({
    query: "What are the current trends in tech stocks?",
    session_id: "test_frontend_" + Date.now(),
    user_id: "frontend_test"
  });

  return new Promise((resolve) => {
    const options = {
      hostname: 'localhost',
      port: 8001,
      path: '/chat',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': testData.length
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode === 200) {
          console.log('✅ Chat API is working');
          try {
            const response = JSON.parse(data);
            console.log(`   Response length: ${response.response.length} characters`);
            console.log(`   Tools used: ${response.tools_used.length}`);
            console.log(`   Execution time: ${response.execution_time_ms}ms`);
            
            // Check for enhanced tracking
            let totalWebsites = 0;
            let totalQueries = 0;
            response.tools_used.forEach(tool => {
              totalWebsites += tool.websites_visited?.length || 0;
              totalQueries += tool.sql_queries?.length || 0;
            });
            
            console.log(`   Websites visited: ${totalWebsites}`);
            console.log(`   SQL queries: ${totalQueries}`);
            resolve(true);
          } catch (e) {
            console.log('❌ Invalid JSON response from chat API');
            resolve(false);
          }
        } else {
          console.log(`❌ Chat API failed: ${res.statusCode}`);
          resolve(false);
        }
      });
    });

    req.on('error', () => {
      console.log('❌ Chat API request failed');
      resolve(false);
    });

    req.setTimeout(30000, () => {
      console.log('⏰ Chat API timeout (this is normal for complex queries)');
      resolve(false);
    });

    req.write(testData);
    req.end();
  });
}

async function runTests() {
  console.log('=== Frontend Simplified Finance Agent Tests ===\n');
  
  const backendOk = await testBackendConnection();
  console.log();
  
  const frontendOk = await testFrontendConnection();
  console.log();
  
  if (backendOk) {
    await testChatAPI();
    console.log();
  }
  
  console.log('📋 Test Summary:');
  console.log(`   Backend: ${backendOk ? '✅ OK' : '❌ FAIL'}`);
  console.log(`   Frontend: ${frontendOk ? '✅ OK' : '❌ FAIL'}`);
  
  if (backendOk && frontendOk) {
    console.log('\n🎉 All systems ready! Visit http://localhost:3000 to use the application.');
    console.log('\n💡 Features to test:');
    console.log('   • Ask about financial markets or stocks');
    console.log('   • Check tool usage details with website visits');
    console.log('   • View SQL queries executed');
    console.log('   • Expand tool details to see full tracking');
    console.log('   • Test session management in sidebar');
  } else {
    console.log('\n⚠️  Some services are not running. Please check the setup.');
    if (!backendOk) {
      console.log('   Start backend: cd backend && python start_simple.py');
    }
    if (!frontendOk) {
      console.log('   Start frontend: cd frontend && npm run dev');
    }
  }
}

runTests().catch(console.error);
