const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);
const path = require('path');

app.use(express.json());

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'admin.html')));

let tickets = [];
let isSystemActive = true; 
let cooldowns = {}; // بۆ پاشەکەوتکردنی کاتی قفڵ بوونی کڕیارەکان

const adminsList = {
    "owner": "owner123",
    "manager": "manager123",
    "admin": "moneta123"
};

app.post('/api/admin-login', (req, res) => {
    const { username, password } = req.body;
    if (adminsList[username] && adminsList[username] === password) { 
        res.json({ success: true, role: username });
    } else {
        res.json({ success: false, message: 'ناوی بەکارهێنەر یان پاسوۆرد هەڵەیە! ❌' });
    }
});

app.get('/tickets', (req, res) => res.json(tickets));
app.get('/api/system-status', (req, res) => res.json({ active: isSystemActive }));

function getCooldownTime(phone) {
    if (!cooldowns[phone]) return null;
    const now = Date.now();
    const diff = cooldowns[phone] - now;
    if (diff <= 0) {
        delete cooldowns[phone];
        return null;
    }
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    return { hours, minutes };
}

io.on('connection', (socket) => {
    // کاتێک کڕیارێک یان ئەدمینێک پەیوەست دەبێت، دۆخی ئێستای سیستەمی پێ دەدەین
    socket.emit('system_status_update', { active: isSystemActive });

    socket.on('create_ticket', (data) => {
        if (!isSystemActive) {
            socket.emit('system_error', { message: 'سیستمەکە داخراوە، ناتوانیت تیکێت بنێریت!' });
            return;
        }

        const timeLeft = getCooldownTime(data.phone);
        if (timeLeft) {
            socket.emit('cooldown_error', timeLeft);
            return;
        }

        if (data.name === 'Check' && data.text === 'Check') {
            return;
        }

        const newTicket = {
            id: '_' + Math.random().toString(36).substr(2, 9),
            name: data.name,
            phone: data.phone,
            text: data.text,
            status: 'Pending',
            messages: [{ sender: 'client', text: data.text }]
        };
        tickets.push(newTicket);
        socket.emit('ticket_created', { ticketId: newTicket.id });
        io.emit('ticket_list_update', tickets);
    });

    socket.on('send_message', (data) => {
        if (!isSystemActive) {
            return;
        }

        const ticket = tickets.find(t => t.id === data.ticketId);
        if(ticket) {
            ticket.messages.push({ sender: data.sender, text: data.text });
            io.emit('receive_message', data);
            io.emit('ticket_list_update', tickets);
        }
    });

    socket.on('update_ticket_status', (data) => {
        const ticket = tickets.find(t => t.id === data.ticketId);
        if(ticket) {
            ticket.status = data.status;
            
            if (data.status === 'Completed') {
                const cooldownDuration = 1 * 60 * 60 * 1000; 
                cooldowns[ticket.phone] = Date.now() + cooldownDuration;
            }

            io.emit('ticket_status_changed', data);
            io.emit('ticket_list_update', tickets);
        }
    });

    // ئەم بەشە لێرەدا کار دەکات کاتێک ئۆنەر دوگمەکە دادەنێت
    socket.on('toggle_system_global', (data) => {
        isSystemActive = data.active;
        io.emit('system_status_update', { active: isSystemActive });
    });
});

http.listen(3000, () => console.log('Server is running on port 3000'));