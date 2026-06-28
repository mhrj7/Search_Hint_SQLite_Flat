#!/bin/bash
set -e

echo "1. Creating Firewall Rule for Port 3000..."
gcloud compute firewall-rules create allow-port-3000 --allow tcp:3000 --source-ranges=0.0.0.0/0 --target-tags=http-server || true

echo "2. Waiting for VM to initialize SSH keys..."
sleep 5

echo "3. Copying search engine zip to VM..."
gcloud compute scp search-engine-flat.zip ubuntu@search-engine-server-flat:~ --zone=asia-south1-a --quiet

echo "4. Connecting to VM to install Node.js and PM2..."
gcloud compute ssh ubuntu@search-engine-server-flat --zone=asia-south1-a --quiet --command="
  sudo apt update && sudo apt install unzip gcc g++ make -y &&
  if [ ! -f /swapfile ]; then
    sudo fallocate -l 5G /swapfile &&
    sudo chmod 600 /swapfile &&
    sudo mkswap /swapfile &&
    sudo swapon /swapfile || true
  fi &&
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - &&
  sudo apt install -y nodejs &&
  unzip -o search-engine-flat.zip -d search-engine-flat &&
  cd search-engine-flat &&
  npm install &&
  sudo npm install -g pm2 &&
  pm2 start server.js
"

echo "5. Retrieving Public IP Address..."
IP=$(gcloud compute instances describe search-engine-server-flat --zone=asia-south1-a --format='get(networkInterfaces[0].accessConfigs[0].natIP)')

echo "================================================="
echo "✅ FLAT API DEPLOYMENT COMPLETE!"
echo "Your FLAT search API is live at:"
echo "http://$IP:3000/api/search?q=mys"
echo "================================================="
