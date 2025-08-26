const express = require('express');
const bodyParser = require('body-parser');
const TelegramBot = require('node-telegram-bot-api');
const fs = require('fs');
const path = require('path');

// Use environment variables for token and webAppUrl
const token = process.env.TELEGRAM_BOT_TOKEN;
const webAppUrl = process.env.WEBAPP_URL;

// Create a bot instance
const bot = new TelegramBot(token);

// Create Express app
const app = express();
app.use(bodyParser.json());

// In-memory storage for user data
const userData = {};

// Country flag emojis mapping (truncated for brevity)
const countryFlags = {
  'US': '🇺🇸', 'GB': '🇬🇧', 'AU': '🇦🇺', 'CA': '🇨🇦', 'DE': '🇩🇪',
  'FR': '🇫🇷', 'JP': '🇯🇵', 'BR': '🇧🇷', 'AE': '🇦🇪', 'IN': '🇮🇳',
  // Add all other country codes from the original React app
};

// Mock country codes mapping (truncated for brevity)
const getCountryCode = (countryName) => {
  const countryMap = {
    'uk': 'GB', 'us': 'US', 'uae': 'AE', 'united states': 'US',
    'united kingdom': 'GB', 'united arab emirates': 'AE',
    // Add all other country mappings from the original React app
  };
  const normalized = countryName.toLowerCase().trim();
  return countryMap[normalized] || countryName.toUpperCase().slice(0, 2) || 'XX';
};

// Get flag emoji from country code
const getFlagEmoji = (countryCode) => {
  return countryFlags[countryCode] || '🌐';
};

// Get full country name from country code (truncated for brevity)
const getFullCountryName = (countryCode) => {
  const countryNames = {
    'US': 'United States', 'GB': 'United Kingdom', 'AU': 'Australia',
    'CA': 'Canada', 'DE': 'Germany', 'FR': 'France', 'JP': 'Japan',
    // Add all other country names from the original React app
  };
  return countryNames[countryCode] || countryCode;
};

// Extract and sort entries (same as in React app)
const extractAndSortEntries = (fileContent) => {
  const entries = [];
  const lines = fileContent.trim().split('\n');
  
  for (const line of lines) {
    if (line.includes("Country: ") && line.includes("availablePoints = ")) {
      try {
        // Extract mail:pass
        const mailPassMatch = line.match(/^(.*?):(.*?)\s*\|/);
        const mailPass = mailPassMatch ? `${mailPassMatch[1]}:${mailPassMatch[2]}` : '';
        
        // Extract display name
        const displayNameMatch = line.match(/displayName\s*=\s*(.*?)(\s*\||$)/);
        const displayName = displayNameMatch ? displayNameMatch[1].trim() : '';
        
        // Extract available points
        const availablePointsMatch = line.match(/availablePoints\s*=\s*(\d+)/);
        const availablePoints = availablePointsMatch ? parseInt(availablePointsMatch[1], 10) : 0;
        
        // Extract lifetime points redeemed
        const lifetimePointsRedeemedMatch = line.match(/lifetimePointsRedeemed\s*=\s*(\d+)/);
        const lifetimePointsRedeemed = lifetimePointsRedeemedMatch ? parseInt(lifetimePointsRedeemedMatch[1], 10) : 0;
        
        // Extract country
        const countryMatch = line.match(/Country:\s*(.*?)(\s*\]|\s*\|)/);
        const country = countryMatch ? countryMatch[1].trim() : '';
        
        // Extract Microsoft balance
        const microsoftBalanceMatch = line.match(/Microsoft Balance\s*=\s*\$(\d+\.\d+)/);
        const microsoftBalance = microsoftBalanceMatch ? parseFloat(microsoftBalanceMatch[1]) : 0;
        
        // Determine country code and flag
        const countryCode = getCountryCode(country);
        const flag = getFlagEmoji(countryCode);
        
        // Calculate points category
        const pointsCategory = availablePoints > 20000 ? 'Elite' : 
                             availablePoints > 10000 ? 'High' : 
                             availablePoints > 5000 ? 'Medium' : 'Low';
        
        // Create entry object with only the required fields
        entries.push({
          mail_pass: mailPass,
          country: country,
          country_code: countryCode,
          country_full_name: getFullCountryName(countryCode),
          flag: flag,
          available_points: availablePoints,
          lifetime_points_redeemed: lifetimePointsRedeemed,
          microsoft_balance: microsoftBalance,
          points_category: pointsCategory,
          fire_emoji: availablePoints > 10000 ? "🔥" : "",
          balance_fire_emoji: microsoftBalance > 1.0 ? "🔥" : "",
          is_premium: availablePoints > 15000 || microsoftBalance > 5
        });
      } catch (e) {
        console.log(`Skipping line due to error: ${e.message}`);
      }
    }
  }
  return entries;
};

// Calculate statistics (same as in React app)
const calculateStats = (entries) => {
  if (entries.length === 0) return {};
  
  const totalPoints = entries.reduce((sum, entry) => sum + entry.available_points, 0);
  const avgPoints = Math.round(totalPoints / entries.length);
  const maxPoints = Math.max(...entries.map(e => e.available_points));
  const minPoints = Math.min(...entries.map(e => e.available_points));
  const countryCount = [...new Set(entries.map(e => e.country_code))].length;
  const premiumCount = entries.filter(e => e.is_premium).length;
  const highBalanceCount = entries.filter(e => e.microsoft_balance > 5).length;
  const tgSaveCount = entries.filter(e => e.available_points > 4000).length;
  
  // Points categories
  const pointsCategories = {
    elite: entries.filter(e => e.points_category === 'Elite').length,
    high: entries.filter(e => e.points_category === 'High').length,
    medium: entries.filter(e => e.points_category === 'Medium').length,
    low: entries.filter(e => e.points_category === 'Low').length
  };
  
  return {
    totalAccounts: entries.length,
    totalPoints,
    avgPoints,
    maxPoints,
    minPoints,
    countryCount,
    premiumCount,
    highBalanceCount,
    tgSaveCount,
    pointsCategories
  };
};

// Sort entries
const sortEntries = (entriesToSort, key, direction = 'descending') => {
  return [...entriesToSort].sort((a, b) => {
    let aValue = a[key];
    let bValue = b[key];
    
    // Special handling for different data types
    if (key === 'available_points' || key === 'lifetime_points_redeemed' || 
        key === 'microsoft_balance') {
      aValue = parseFloat(aValue) || 0;
      bValue = parseFloat(bValue) || 0;
    }
    
    if (aValue < bValue) {
      return direction === 'ascending' ? -1 : 1;
    }
    if (aValue > bValue) {
      return direction === 'ascending' ? 1 : -1;
    }
    return 0;
  });
};

// Filter entries
const filterEntries = (entries, filters) => {
  let filtered = [...entries];
  
  // Apply search filter
  if (filters.searchTerm) {
    filtered = filtered.filter(entry => 
      entry.mail_pass.toLowerCase().includes(filters.searchTerm.toLowerCase()) ||
      entry.country.toLowerCase().includes(filters.searchTerm.toLowerCase()) ||
      entry.country_code.toLowerCase().includes(filters.searchTerm.toLowerCase())
    );
  }
  
  // Apply points filter
  if (filters.minPoints) {
    filtered = filtered.filter(entry => entry.available_points >= parseInt(filters.minPoints, 10));
  }
  
  // Apply country filter
  if (filters.selectedCountry) {
    filtered = filtered.filter(entry => entry.country_code === filters.selectedCountry);
  }
  
  // Apply category filter
  if (filters.selectedCategory) {
    if (filters.selectedCategory === 'high_balance') {
      filtered = filtered.filter(entry => entry.microsoft_balance > 5);
    } else if (filters.selectedCategory === 'premium') {
      filtered = filtered.filter(entry => entry.is_premium);
    } else if (filters.selectedCategory.startsWith('points_')) {
      const category = filters.selectedCategory.replace('points_', '');
      filtered = filtered.filter(entry => entry.points_category === category.charAt(0).toUpperCase() + category.slice(1));
    }
  }
  
  return filtered;
};

// Format statistics for Telegram
const formatStats = (stats) => {
  return `📊 *Statistics:*
  
👥 *Total Accounts:* ${stats.totalAccounts}
💎 *Total Points:* ${stats.totalPoints.toLocaleString()}
📊 *Avg Points:* ${stats.avgPoints.toLocaleString()}
🏆 *Max Points:* ${stats.maxPoints.toLocaleString()}
🌐 *Countries:* ${stats.countryCount}
🌟 *Elite Accounts:* ${stats.pointsCategories?.elite || 0}
💰 *High Balance:* ${stats.highBalanceCount}
🎯 *TG Save:* ${stats.tgSaveCount}`;
};

// Format entry for Telegram
const formatEntry = (entry) => {
  return `${entry.flag} *${entry.country_full_name}*
\`${entry.mail_pass}\`
*Available:* ${entry.available_points.toLocaleString()} ${entry.fire_emoji}
*Lifetime:* ${entry.lifetime_points_redeemed.toLocaleString()}
*Balance:* $${entry.microsoft_balance.toFixed(2)} ${entry.balance_fire_emoji}`;
};

// Handle /start command
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  
  bot.sendMessage(chatId, 
    `🎮 *Xbox Account Processor Bot* 🎮

Welcome! I can help you process and analyze Xbox account data.

*How to use me:*
1. Send me a text file with Xbox account data
2. Or paste the data directly in the chat
3. I'll analyze it and show you statistics
4. Then you can filter, sort, and export the results

Try sending me a file or pasting some data now!`, 
    { parse_mode: 'Markdown' }
  );
});

// Handle /help command
bot.onText(/\/help/, (msg) => {
  const chatId = msg.chat.id;
  
  bot.sendMessage(chatId, 
    `📚 *Help & Commands* 📚

*Available Commands:*
/start - Start the bot and get instructions
/help - Show this help message
/clear - Clear your current data
/stats - Show statistics for your current data
/export - Export your current data in different formats

*How to use:*
1. Send me a text file with Xbox account data
2. Or paste the data directly in the chat
3. I'll process it and show you statistics
4. Use the buttons to filter, sort, and export

*Supported data format:*
The data should contain lines with:
- Country: [country]
- availablePoints = [number]
- displayName = [name]
- Microsoft Balance = $[amount]
- And other account details`, 
    { parse_mode: 'Markdown' }
  );
});

// Handle /clear command
bot.onText(/\/clear/, (msg) => {
  const chatId = msg.chat.id;
  delete userData[chatId];
  
  bot.sendMessage(chatId, 
    `🗑️ *Data Cleared* 🗑️

Your current data has been cleared. Send me a new file or paste new data to start again.`, 
    { parse_mode: 'Markdown' }
  );
});

// Handle /stats command
bot.onText(/\/stats/, (msg) => {
  const chatId = msg.chat.id;
  const user = userData[chatId];
  
  if (!user || !user.entries || user.entries.length === 0) {
    bot.sendMessage(chatId, 
      `❌ *No Data Available* ❌

You don't have any data loaded. Send me a file or paste some data first.`, 
      { parse_mode: 'Markdown' }
    );
    return;
  }
  
  const stats = calculateStats(user.entries);
  bot.sendMessage(chatId, formatStats(stats), { parse_mode: 'Markdown' });
});

// Handle /export command
bot.onText(/\/export/, (msg) => {
  const chatId = msg.chat.id;
  const user = userData[chatId];
  
  if (!user || !user.entries || user.entries.length === 0) {
    bot.sendMessage(chatId, 
      `❌ *No Data Available* ❌

You don't have any data loaded. Send me a file or paste some data first.`, 
      { parse_mode: 'Markdown' }
    );
    return;
  }
  
  const options = {
    reply_markup: {
      inline_keyboard: [
        [
          { text: '📄 Text Format', callback_data: 'export_text' },
          { text: '📊 CSV Format', callback_data: 'export_csv' }
        ],
        [
          { text: '🎯 TG Save Format', callback_data: 'export_tgsave' },
          { text: '🌐 Pasteview', callback_data: 'export_pasteview' }
        ]
      ]
    }
  };
  
  bot.sendMessage(chatId, 
    `📤 *Export Options* 📤

Choose how you'd like to export your data:`, 
    { 
      parse_mode: 'Markdown',
      reply_markup: options.reply_markup
    }
  );
});

// Handle text messages
bot.on('message', (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  
  // Skip commands
  if (text.startsWith('/')) return;
  
  // Process the text as data
  processUserData(chatId, text);
});

// Handle document messages (files)
bot.on('document', (msg) => {
  const chatId = msg.chat.id;
  const fileId = msg.document.file_id;
  
  // Download the file
  bot.getFileLink(fileId).then(fileLink => {
    // Fetch the file content
    fetch(fileLink)
      .then(response => response.text())
      .then(data => {
        processUserData(chatId, data);
      })
      .catch(err => {
        console.error('Error fetching file:', err);
        bot.sendMessage(chatId, '❌ Error processing your file. Please try again.');
      });
  });
});

// Process user data
const processUserData = (chatId, data) => {
  bot.sendMessage(chatId, '⏳ Processing your data...');
  
  try {
    const entries = extractAndSortEntries(data);
    
    if (entries.length === 0) {
      bot.sendMessage(chatId, 
        `❌ *No Valid Data Found* ❌

I couldn't find any valid Xbox account data in your input. Please check the format and try again.`, 
        { parse_mode: 'Markdown' }
      );
      return;
    }
    
    const stats = calculateStats(entries);
    
    // Store user data
    userData[chatId] = {
      entries: entries,
      filteredEntries: entries,
      stats: stats,
      filters: {
        searchTerm: '',
        minPoints: '',
        selectedCountry: '',
        selectedCategory: ''
      },
      sortConfig: {
        key: 'available_points',
        direction: 'descending'
      }
    };
    
    // Show statistics
    bot.sendMessage(chatId, formatStats(stats), { parse_mode: 'Markdown' })
      .then(() => {
        // Show action buttons
        const options = {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🔍 Filter', callback_data: 'show_filters' },
                { text: '🔄 Sort', callback_data: 'show_sort' }
              ],
              [
                { text: '📤 Export', callback_data: 'export_options' },
                { text: '🗑️ Clear', callback_data: 'clear_data' }
              ],
              [
                { text: '📊 Show Top 10', callback_data: 'show_top10' }
              ]
            ]
          }
        };
        
        bot.sendMessage(chatId, 
          `✅ *Data Processed Successfully* ✅

I've processed ${entries.length} accounts. What would you like to do next?`, 
          { 
            parse_mode: 'Markdown',
            reply_markup: options.reply_markup
          }
        );
      });
  } catch (error) {
    console.error('Error processing data:', error);
    bot.sendMessage(chatId, '❌ Error processing your data. Please try again.');
  }
};

// Handle callback queries
bot.on('callback_query', (query) => {
  const chatId = query.message.chat.id;
  const data = query.data;
  const user = userData[chatId];
  
  if (!user) {
    bot.answerCallbackQuery(query.id, { text: 'No data available. Please send data first.' });
    return;
  }
  
  switch (data) {
    case 'show_filters':
      showFilters(chatId);
      break;
      
    case 'show_sort':
      showSortOptions(chatId);
      break;
      
    case 'export_options':
      showExportOptions(chatId);
      break;
      
    case 'clear_data':
      delete userData[chatId];
      bot.sendMessage(chatId, 
        `🗑️ *Data Cleared* 🗑️

Your current data has been cleared. Send me a new file or paste new data to start again.`, 
        { parse_mode: 'Markdown' }
      );
      break;
      
    case 'show_top10':
      showTop10(chatId);
      break;
      
    case 'export_text':
      exportAsText(chatId);
      break;
      
    case 'export_csv':
      exportAsCSV(chatId);
      break;
      
    case 'export_tgsave':
      exportAsTGSave(chatId);
      break;
      
    case 'export_pasteview':
      exportToPasteview(chatId);
      break;
      
    default:
      // Handle filter and sort options
      if (data.startsWith('filter_')) {
        handleFilter(chatId, data);
      } else if (data.startsWith('sort_')) {
        handleSort(chatId, data);
      }
  }
  
  bot.answerCallbackQuery(query.id);
});

// Show filter options
const showFilters = (chatId) => {
  const user = userData[chatId];
  const uniqueCountries = [...new Set(user.entries.map(e => e.country_code))].sort();
  
  const countryButtons = uniqueCountries.map(country => [
    { text: `${countryFlags[country] || '🌐'} ${country}`, callback_data: `filter_country_${country}` }
  ]);
  
  const options = {
    reply_markup: {
      inline_keyboard: [
        [
          { text: '🔍 Search', callback_data: 'filter_search' },
          { text: '💎 Min Points', callback_data: 'filter_minpoints' }
        ],
        [
          { text: '🌟 Premium', callback_data: 'filter_category_premium' },
          { text: '💰 High Balance', callback_data: 'filter_category_high_balance' }
        ],
        [
          { text: '🔼 High Points', callback_data: 'filter_category_points_high' },
          { text: '🔥 Elite Points', callback_data: 'filter_category_points_elite' }
        ],
        [
          { text: '🔄 Reset Filters', callback_data: 'filter_reset' },
          { text: '⬅️ Back', callback_data: 'back_to_main' }
        ],
        ...countryButtons.slice(0, 10) // Show first 10 countries
      ]
    }
  };
  
  bot.sendMessage(chatId, 
    `🔍 *Filter Options* 🔍

Current filters:
- Search: ${user.filters.searchTerm || 'None'}
- Min Points: ${user.filters.minPoints || 'None'}
- Country: ${user.filters.selectedCountry || 'None'}
- Category: ${user.filters.selectedCategory || 'None'}

Select a filter option:`, 
    { 
      parse_mode: 'Markdown',
      reply_markup: options.reply_markup
    }
  );
};

// Show sort options
const showSortOptions = (chatId) => {
  const user = userData[chatId];
  const currentSort = `${user.sortConfig.key} (${user.sortConfig.direction})`;
  
  const options = {
    reply_markup: {
      inline_keyboard: [
        [
          { text: '💎 Points', callback_data: 'sort_available_points' },
          { text: '📈 Lifetime Points', callback_data: 'sort_lifetime_points_redeemed' }
        ],
        [
          { text: '💰 Balance', callback_data: 'sort_microsoft_balance' },
          { text: '🌐 Country', callback_data: 'sort_country_code' }
        ],
        [
          { text: '📧 Account', callback_data: 'sort_mail_pass' },
          { text: '🏷️ Category', callback_data: 'sort_points_category' }
        ],
        [
          { text: '⬆️ Ascending', callback_data: 'sort_direction_ascending' },
          { text: '⬇️ Descending', callback_data: 'sort_direction_descending' }
        ],
        [
          { text: '⬅️ Back', callback_data: 'back_to_main' }
        ]
      ]
    }
  };
  
  bot.sendMessage(chatId, 
    `🔄 *Sort Options* 🔄

Current sort: ${currentSort}

Select a sort option:`, 
    { 
      parse_mode: 'Markdown',
      reply_markup: options.reply_markup
    }
  );
};

// Show export options
const showExportOptions = (chatId) => {
  const options = {
    reply_markup: {
      inline_keyboard: [
        [
          { text: '📄 Text Format', callback_data: 'export_text' },
          { text: '📊 CSV Format', callback_data: 'export_csv' }
        ],
        [
          { text: '🎯 TG Save Format', callback_data: 'export_tgsave' },
          { text: '🌐 Pasteview', callback_data: 'export_pasteview' }
        ],
        [
          { text: '⬅️ Back', callback_data: 'back_to_main' }
        ]
      ]
    }
  };
  
  bot.sendMessage(chatId, 
    `📤 *Export Options* 📤

Choose how you'd like to export your data:`, 
    { 
      parse_mode: 'Markdown',
      reply_markup: options.reply_markup
    }
  );
};

// Show top 10 accounts
const showTop10 = (chatId) => {
  const user = userData[chatId];
  const top10 = sortEntries(user.filteredEntries, 'available_points', 'descending').slice(0, 10);
  
  let message = `🏆 *Top 10 Accounts by Points* 🏆\n\n`;
  
  top10.forEach((entry, index) => {
    message += `${index + 1}. ${formatEntry(entry)}\n\n`;
  });
  
  bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
};

// Export as text
const exportAsText = (chatId) => {
  const user = userData[chatId];
  
  const outputText = user.filteredEntries.map(entry => {
    let result = `${entry.flag} ${entry.country_full_name}\n`;
    result += `${entry.mail_pass}\n`;
    result += `Available: ${entry.available_points.toLocaleString()} ${entry.fire_emoji}\n`;
    result += `Lifetime: ${entry.lifetime_points_redeemed.toLocaleString()}\n`;
    result += `Balance: $${entry.microsoft_balance.toFixed(2)} ${entry.balance_fire_emoji}\n\n`;
    return result;
  }).join('');
  
  const fileName = `xbox_accounts_${new Date().toISOString().split('T')[0]}.txt`;
  
  bot.sendDocument(chatId, Buffer.from(outputText), {}, { filename: fileName });
};

// Export as CSV
const exportAsCSV = (chatId) => {
  const user = userData[chatId];
  
  const headers = [
    'Country', 'Email/Password', 'Available Points', 
    'Lifetime Points', 'Microsoft Balance'
  ];
  
  const csvContent = [
    headers.join(','),
    ...user.filteredEntries.map(entry => 
      `"${entry.country_full_name}","${entry.mail_pass}",${entry.available_points},${entry.lifetime_points_redeemed},${entry.microsoft_balance}`
    )
  ].join('\n');
  
  const fileName = `xbox_accounts_${new Date().toISOString().split('T')[0]}.csv`;
  
  bot.sendDocument(chatId, Buffer.from(csvContent), {}, { filename: fileName });
};

// Export as TG Save
const exportAsTGSave = (chatId) => {
  const user = userData[chatId];
  
  // Filter entries with available points > 4000
  const tgSaveEntries = user.filteredEntries.filter(entry => entry.available_points > 4000);
  
  if (tgSaveEntries.length === 0) {
    bot.sendMessage(chatId, '❌ No accounts with available points > 4000 found.');
    return;
  }
  
  // Sort by available points (highest to lowest)
  const sortedEntries = [...tgSaveEntries].sort((a, b) => b.available_points - a.available_points);
  
  // Create the raw format output
  const outputText = sortedEntries.map(entry => 
    `${entry.mail_pass} | ${entry.country_code} | ${entry.available_points.toLocaleString()} ${entry.fire_emoji}`
  ).join('\n');
  
  const fileName = `tg_save_${new Date().toISOString().split('T')[0]}.txt`;
  
  bot.sendDocument(chatId, Buffer.from(outputText), {}, { filename: fileName });
};

// Export to Pasteview
const exportToPasteview = (chatId) => {
  const user = userData[chatId];
  
  const content = user.filteredEntries.map(entry => {
    let result = `${entry.flag} ${entry.country_full_name}\n`;
    result += `${entry.mail_pass}\n`;
    result += `Available: ${entry.available_points.toLocaleString()} ${entry.fire_emoji}\n`;
    result += `Lifetime: ${entry.lifetime_points_redeemed.toLocaleString()}\n`;
    result += `Balance: $${entry.microsoft_balance.toFixed(2)} ${entry.balance_fire_emoji}\n\n`;
    return result;
  }).join('');
  
  // In a real implementation, you would send this to your Pasteview API
  // For now, we'll just send a message with the content
  bot.sendMessage(chatId, 
    `🌐 *Pasteview Export* 🌐

Your data has been prepared for Pasteview. In a real implementation, this would be uploaded to Pasteview and you would receive a link.

Here's a preview of the content:

\`\`\`
${content.substring(0, 1000)}${content.length > 1000 ? '...' : ''}
\`\`\`

Total length: ${content.length} characters`, 
    { parse_mode: 'Markdown' }
  );
};

// Handle filter actions
const handleFilter = (chatId, data) => {
  const user = userData[chatId];
  
  if (data === 'filter_reset') {
    user.filters = {
      searchTerm: '',
      minPoints: '',
      selectedCountry: '',
      selectedCategory: ''
    };
    user.filteredEntries = [...user.entries];
    
    bot.sendMessage(chatId, 
      `🔄 *Filters Reset* 🔄

All filters have been reset. Showing all ${user.filteredEntries.length} accounts.`, 
      { parse_mode: 'Markdown' }
    );
    return;
  }
  
  if (data === 'filter_search') {
    bot.sendMessage(chatId, 
      `🔍 *Search Filter* 🔍

Please send me the search term you'd like to filter by. This will search in email, country, and country code.`, 
      { parse_mode: 'Markdown' }
    );
    
    // Set up a one-time handler for the next message
    bot.once('message', (msg) => {
      if (msg.chat.id === chatId && !msg.text.startsWith('/')) {
        user.filters.searchTerm = msg.text;
        applyFilters(chatId);
      }
    });
    return;
  }
  
  if (data === 'filter_minpoints') {
    bot.sendMessage(chatId, 
      `💎 *Minimum Points Filter* 💎

Please send me the minimum points value. Only accounts with at least this many points will be shown.`, 
      { parse_mode: 'Markdown' }
    );
    
    // Set up a one-time handler for the next message
    bot.once('message', (msg) => {
      if (msg.chat.id === chatId && !msg.text.startsWith('/')) {
        const minPoints = parseInt(msg.text, 10);
        if (!isNaN(minPoints)) {
          user.filters.minPoints = minPoints.toString();
          applyFilters(chatId);
        } else {
          bot.sendMessage(chatId, '❌ Invalid number. Please send a valid number.');
        }
      }
    });
    return;
  }
  
  if (data.startsWith('filter_country_')) {
    const countryCode = data.replace('filter_country_', '');
    user.filters.selectedCountry = countryCode;
    applyFilters(chatId);
    return;
  }
  
  if (data.startsWith('filter_category_')) {
    const category = data.replace('filter_category_', '');
    user.filters.selectedCategory = category;
    applyFilters(chatId);
    return;
  }
  
  if (data === 'back_to_main') {
    showMainOptions(chatId);
    return;
  }
};

// Apply filters and update filtered entries
const applyFilters = (chatId) => {
  const user = userData[chatId];
  user.filteredEntries = filterEntries(user.entries, user.filters);
  
  bot.sendMessage(chatId, 
    `✅ *Filters Applied* ✅

Showing ${user.filteredEntries.length} of ${user.entries.length} accounts.

Current filters:
- Search: ${user.filters.searchTerm || 'None'}
- Min Points: ${user.filters.minPoints || 'None'}
- Country: ${user.filters.selectedCountry || 'None'}
- Category: ${user.filters.selectedCategory || 'None'}`, 
    { parse_mode: 'Markdown' }
  );
};

// Handle sort actions
const handleSort = (chatId, data) => {
  const user = userData[chatId];
  
  if (data.startsWith('sort_direction_')) {
    const direction = data.replace('sort_direction_', '');
    user.sortConfig.direction = direction;
    applySort(chatId);
    return;
  }
  
  if (data.startsWith('sort_')) {
    const key = data.replace('sort_', '');
    user.sortConfig.key = key;
    applySort(chatId);
    return;
  }
  
  if (data === 'back_to_main') {
    showMainOptions(chatId);
    return;
  }
};

// Apply sorting and update filtered entries
const applySort = (chatId) => {
  const user = userData[chatId];
  user.filteredEntries = sortEntries(user.filteredEntries, user.sortConfig.key, user.sortConfig.direction);
  
  bot.sendMessage(chatId, 
    `✅ *Sorting Applied* ✅

Accounts sorted by ${user.sortConfig.key} (${user.sortConfig.direction}).

Showing ${user.filteredEntries.length} accounts.`, 
    { parse_mode: 'Markdown' }
  );
};

// Show main options
const showMainOptions = (chatId) => {
  const options = {
    reply_markup: {
      inline_keyboard: [
        [
          { text: '🔍 Filter', callback_data: 'show_filters' },
          { text: '🔄 Sort', callback_data: 'show_sort' }
        ],
        [
          { text: '📤 Export', callback_data: 'export_options' },
          { text: '🗑️ Clear', callback_data: 'clear_data' }
        ],
        [
          { text: '📊 Show Top 10', callback_data: 'show_top10' }
        ]
      ]
    }
  };
  
  bot.sendMessage(chatId, 
    `🎮 *Main Menu* 🎮

What would you like to do with your data?`, 
    { 
      parse_mode: 'Markdown',
      reply_markup: options.reply_markup
    }
  );
};

// Webhook endpoint for Render
app.post(`/webhook/${token}`, (req, res) => {
  bot.processUpdate(req.body);
  res.sendStatus(200);
});

// Health check endpoint to keep the bot alive
app.get('/', (req, res) => {
  res.send('Xbox Account Processor Bot is running!');
});

// Set the webhook
bot.setWebHook(`${webAppUrl}/webhook/${token}`).then(() => {
  console.log('Webhook set successfully');
}).catch(err => {
  console.error('Error setting webhook:', err);
});

// Start the server
const PORT = process.env.PORT || 10000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

// Keep the bot alive by pinging it every 10 minutes
setInterval(() => {
  fetch(`${webAppUrl}`)
    .then(() => console.log('Ping successful'))
    .catch(err => console.error('Ping failed:', err));
}, 600000); // 10 minutes
