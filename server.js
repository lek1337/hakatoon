const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Хранилище для онлайн пользователей и сообщений
const onlineUsers = new Map();
const messageHistory = [];

// Serve static files
app.use(express.static(path.join(__dirname)));

// API для отправки email (демо-версия)
app.use(express.json());

app.post('/api/send-verification-email', (req, res) => {
    const { email, code } = req.body;
    
    console.log(`[EMAIL SERVICE] Отправка кода подтверждения на ${email}: ${code}`);
    
    // В реальном приложении здесь была бы интеграция с email сервисом
    // Например: SendGrid, Mailgun, Amazon SES и т.д.
    
    res.json({ 
        success: true, 
        message: 'Код подтверждения отправлен',
        // Для демо возвращаем код в ответе
        demoCode: code 
    });
});

app.post('/api/send-recovery-email', (req, res) => {
    const { email, code } = req.body;
    
    console.log(`[EMAIL SERVICE] Отправка кода восстановления на ${email}: ${code}`);
    
    res.json({ 
        success: true, 
        message: 'Код восстановления отправлен',
        demoCode: code 
    });
});

// Basic API endpoints
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'OK', 
        message: 'Vaibu server is running',
        features: ['authentication', 'messaging', 'email-verification']
    });
});

// WebSocket для реального времени
wss.on('connection', (ws) => {
    console.log('Новое подключение к мессенджеру');

    let currentUser = null;

    ws.on('message', (data) => {
        try {
            const message = JSON.parse(data);
            
            switch (message.type) {
                case 'user_online':
                    currentUser = {
                        id: message.userId,
                        username: message.username,
                        ws: ws
                    };
                    onlineUsers.set(message.userId, currentUser);
                    
                    // Уведомляем всех о новом онлайн пользователе
                    broadcast({
                        type: 'user_online',
                        userId: message.userId,
                        username: message.username
                    }, message.userId);
                    
                    // Отправляем историю сообщений новому пользователю
                    const userMessages = messageHistory.filter(msg => 
                        msg.senderId === message.userId || msg.receiverId === message.userId
                    );
                    ws.send(JSON.stringify({
                        type: 'message_history',
                        messages: userMessages
                    }));
                    break;
                    
                case 'send_message':
                    const newMessage = {
                        ...message.message,
                        id: 'msg_' + Date.now(),
                        timestamp: new Date().toISOString()
                    };
                    
                    // Сохраняем в историю
                    messageHistory.push(newMessage);
                    
                    // Отправляем получателю если онлайн
                    const receiver = onlineUsers.get(newMessage.receiverId);
                    if (receiver && receiver.ws) {
                        receiver.ws.send(JSON.stringify({
                            type: 'new_message',
                            message: newMessage
                        }));
                    }
                    
                    // Отправляем отправителю подтверждение
                    ws.send(JSON.stringify({
                        type: 'message_sent',
                        message: newMessage
                    }));
                    break;
                    
                case 'typing_start':
                    const typingReceiver = onlineUsers.get(message.receiverId);
                    if (typingReceiver && typingReceiver.ws) {
                        typingReceiver.ws.send(JSON.stringify({
                            type: 'typing_start',
                            userId: message.userId
                        }));
                    }
                    break;
                    
                case 'typing_stop':
                    const stopTypingReceiver = onlineUsers.get(message.receiverId);
                    if (stopTypingReceiver && stopTypingReceiver.ws) {
                        stopTypingReceiver.ws.send(JSON.stringify({
                            type: 'typing_stop',
                            userId: message.userId
                        }));
                    }
                    break;
            }
            
        } catch (error) {
            console.error('Ошибка обработки сообщения:', error);
        }
    });

    ws.on('close', () => {
        console.log('Пользователь отключился от мессенджера');
        if (currentUser) {
            onlineUsers.delete(currentUser.id);
            
            // Уведомляем всех о выходе пользователя
            broadcast({
                type: 'user_offline',
                userId: currentUser.id
            }, currentUser.id);
        }
    });

    ws.on('error', (error) => {
        console.error('WebSocket ошибка:', error);
    });
});

// Функция broadcast для отправки сообщений всем кроме отправителя
function broadcast(message, excludeUserId = null) {
    onlineUsers.forEach((user, userId) => {
        if (userId !== excludeUserId && user.ws.readyState === WebSocket.OPEN) {
            user.ws.send(JSON.stringify(message));
        }
    });
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 Сервер Vaibu запущен на порту ${PORT}`);
    console.log(`🌐 Сайт доступен по: http://localhost:${PORT}`);
    console.log(`📡 WebSocket сервер запущен`);
    console.log(`📧 Email сервис доступен по: http://localhost:${PORT}/api/send-verification-email`);
});