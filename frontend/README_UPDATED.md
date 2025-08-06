# Finance Agent Frontend

A modern, responsive chat interface for the Finance Agent System built with Next.js and Kibo UI components.

## Features

- **Clean Chat Interface**: Built with Kibo UI components for a professional chat experience
- **Real-time Streaming**: Supports streaming responses from the backend
- **Markdown Rendering**: Rich content rendering including tables, math equations, and formatted text
- **Theme Support**: Dark/light mode toggle with system preference detection
- **Session Management**: Automatic session tracking and management
- **Responsive Design**: Works seamlessly on desktop and mobile devices
- **Error Handling**: Graceful error handling with user-friendly messages

## Technology Stack

- **Next.js 15**: React framework with App Router
- **TypeScript**: Type-safe development
- **Tailwind CSS**: Utility-first CSS framework
- **Kibo UI**: Modern AI chat components
- **React Markdown**: Rich text rendering with math support
- **Lucide React**: Beautiful icons
- **next-themes**: Theme management

## Components

### Core Components
- `FinanceChat`: Main chat interface component
- `Markdown`: Rich text renderer with financial content support
- `ThemeToggle`: Light/dark mode toggle

### Kibo UI Components Used
- `AIConversation`: Chat container with scroll management
- `AIMessage`: Individual message display
- `AIInput`: Chat input with submit handling
- `AIMessageAvatar`: User/assistant avatars

## API Integration

The frontend communicates with the Python backend through:
- **POST /api/chat**: Send messages and receive streaming responses
- **Session Management**: Automatic session ID generation and tracking
- **Error Handling**: Comprehensive error handling for backend connectivity

## Getting Started

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Start Development Server**:
   ```bash
   npm run dev
   ```

3. **Build for Production**:
   ```bash
   npm run build
   npm start
   ```

## Environment Setup

Make sure the backend is running on `http://localhost:8000` before using the frontend.

The frontend will be available at `http://localhost:3001` (or 3000 if available).

## Features in Detail

### Chat Interface
- Clean, modern design using Kibo UI components
- Auto-scrolling conversation view
- Real-time typing indicators
- Message timestamps
- Session ID display

### Message Rendering
- **User Messages**: Plain text display
- **Assistant Messages**: Rich markdown rendering with:
  - Headers and text formatting
  - Tables for financial data
  - Code blocks for examples
  - Mathematical equations
  - Lists and blockquotes
  - External links

### Theme Support
- System preference detection
- Manual toggle between light/dark modes
- Consistent theming across all components

### Error Handling
- Backend connectivity errors
- Request timeout handling
- User-friendly error messages
- Automatic retry suggestions

## Development Notes

- Uses Next.js App Router for modern routing
- TypeScript for type safety
- Tailwind CSS for styling
- ESLint for code quality
- Responsive design principles

## Removed Components

The following legacy components were removed in favor of Kibo UI:
- Custom chat components
- Sidebar navigation
- Legacy theme components
- Custom markdown renderer (replaced with enhanced version)
- Button and loading components (using Kibo UI equivalents)

## Future Enhancements

- Voice input support
- File upload capabilities
- Export conversation feature
- Advanced filtering and search
- Conversation history persistence
- Multi-language support
