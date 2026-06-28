#!/bin/bash
set -e

echo "1. Creating Firewall Rule for Port 3000..."
gcloud compute firewall-rules create allow-port-3000 --allow tcp:3000 --source-ranges=0.0.0.0/0 --target-tags=http-server || true

echo "2. Creating e2-highmem-2 VM (16GB RAM)..."
gcloud compute instances create search-engine-server \
  --machine-type=e2-highmem-2 \
  --zone=asia-south1-a \
  --image-family=ubuntu-2204-lts \
  --image-project=ubuntu-os-cloud \
  --boot-disk-size=20GB \
  --tags=http-server,https-server || true

echo "3. Waiting for VM to initialize SSH keys..."
sleep 25

echo "4. Copying search engine zip to VM..."
gcloud compute scp search-engine.zip ubuntu@search-engine-server:~ --zone=asia-south1-a --quiet

echo "5. Connecting to VM to install Node.js and PM2..."
gcloud compute ssh ubuntu@search-engine-server --zone=asia-south1-a --quiet --command="
  sudo apt update && sudo apt install unzip build-essential -y &&
  if [ ! -f /swapfile ]; then
    sudo fallocate -l 5G /swapfile &&
    sudo chmod 600 /swapfile &&
    sudo mkswap /swapfile &&
    sudo swapon /swapfile || true
  fi &&
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - &&
  sudo apt install -y nodejs &&
  unzip -o search-engine.zip -d search-engine &&
  cd search-engine &&
  npm install &&
  sudo npm install -g pm2 &&
  pm2 start server.js
"

echo "6. Retrieving Public IP Address..."
IP=$(gcloud compute instances describe search-engine-server --zone=asia-south1-a --format='get(networkInterfaces[0].accessConfigs[0].natIP)')

echo "================================================="
echo "✅ DEPLOYMENT COMPLETE!"
echo "Your search API is live at:"
echo "http://$IP:3000/api/search?q=maisu"
echo "================================================="
